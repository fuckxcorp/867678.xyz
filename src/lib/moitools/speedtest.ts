import { el } from "./dom";
import { createSpeedChart } from "./speedchart";
import { fetchWithTimeout, pauseBackgroundNetworkTasks } from "./network";

const LATENCY_TARGETS = [
  "https://www.gstatic.com/generate_204",
  "https://yt3.ggpht.com/favicon.ico",
  "https://cp.cloudflare.com/generate_204",
  "https://www.apple.com/library/test/success.html",
  "https://www.qualcomm.cn/cdn-cgi/trace",
  "https://www.miwifi.com/statics/img/wf_btn_off.png",
  "https://necaptcha.nosdn.127.net/ab7f4275c1744aa28e0a8f3a1c58c532.png",
  "https://img.alicdn.com/imgextra/i2/O1CN01qnQCrN1VkzAWiU4Hs_!!6000000002692-2-tps-33-33.png",
  "https://lf3-zlink-tos.ugurl.cn/obj/zebra-public/resource_lmmizj_1632398893.png",
  "https://res.wx.qq.com/a/wx_fed/assets/res/NTI4MWU5.ico",
];

const DOWNLOAD_SOURCES = [
  "https://speed.cloudflare.com/__down?bytes=9999999",
  "https://web1.cachefly.net/speedtest/downloading",
  "https://la.867678.xyz/speedtest",
  "https://au.867678.xyz/speedtest",
  "https://hk.867678.xyz/openlist/openlist-linux-arm64",
  "https://sg.867678.xyz/openlist/openlist-linux-arm64",
];

const UPLOAD_URL = "https://speed.cloudflare.com/__up";
const DOWNLOAD_STREAMS_PER_SOURCE = 2;
const UPLOAD_STREAMS = 8;

const PING_MS = 1_000;
const PING_SAMPLES = 5;
const DOWN_MS = 10_000;
const UP_MS = 6_000;
const CONNECT_TIMEOUT_MS = 10_000;
const UPLOAD_CHUNK = 8 * 1024 * 1024;
const SAMPLE_INTERVAL_MS = 150;
const SAMPLE_WINDOW_MS = 1_000;
const WARMUP_MS = 450;

type SpeedChart = ReturnType<typeof createSpeedChart>;

const withExternal = (
  signal: AbortSignal,
  external: AbortSignal,
): AbortSignal => AbortSignal.any([signal, external]);

const isAbort = (error: unknown): boolean =>
  error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";

const announce = (message: string): void => {
  const status = el("speed-status");
  if (status) status.textContent = message;
};

let activeRun: AbortController | null = null;
let activeCharts: SpeedChart[] = [];

export const cancelActiveSpeedtest = (): void => {
  activeRun?.abort();
  activeRun = null;
  for (const chart of activeCharts) chart.destroy();
  activeCharts = [];
};

const rate = (bytes: number, elapsedMs: number): number =>
  (bytes * 8) / (1_000 * elapsedMs);

const mbps = (bytes: number, elapsedMs: number): string => {
  if (bytes <= 0 || elapsedMs <= 0) return "失败";
  return `${rate(bytes, elapsedMs).toFixed(2)} Mbps`;
};

const liveSpeed = (
  element: HTMLElement,
  bytes: () => number,
  started: number,
  chart: SpeedChart,
): number => {
  const samples: { at: number; bytes: number }[] = [];
  element.textContent = "预热中…";
  return window.setInterval(() => {
    const now = performance.now();
    const elapsed = now - started;
    if (elapsed < WARMUP_MS) return;
    const total = bytes();
    samples.push({ at: now, bytes: total });
    while (samples.length > 1 && now - samples[1].at >= SAMPLE_WINDOW_MS) {
      samples.shift();
    }
    const baseline = samples[0];
    if (now - baseline.at < SAMPLE_WINDOW_MS) return;
    const speed = rate(total - baseline.bytes, now - baseline.at);
    chart.add(elapsed / 1_000, speed);
    element.textContent = `${speed.toFixed(2)} Mbps`;
  }, SAMPLE_INTERVAL_MS);
};

const probeLatency = async (
  source: string,
  external: AbortSignal,
): Promise<{ source: string; latency: number }> => {
  const url = new URL(source);
  url.searchParams.set("_", crypto.randomUUID());
  const start = performance.now();
  await fetchWithTimeout(
    url,
    {
      mode: "no-cors",
      cache: "no-store",
      signal: withExternal(AbortSignal.timeout(PING_MS), external),
    },
    undefined,
    true,
  );
  return { source, latency: performance.now() - start };
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const testPing = async (
  element: HTMLElement,
  external: AbortSignal,
): Promise<boolean> => {
  element.textContent = "探测延迟…";
  announce("正在探测延迟");
  const candidates = (
    await Promise.allSettled(
      LATENCY_TARGETS.map((url) => probeLatency(url, external)),
    )
  ).flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  if (external.aborted) {
    element.textContent = "已停止";
    return false;
  }
  if (!candidates.length) {
    element.textContent = "超时";
    announce("延迟探测超时");
    return false;
  }
  const fastest = candidates.reduce((best, candidate) =>
    candidate.latency < best.latency ? candidate : best,
  );
  const samples: number[] = [];
  for (let index = 0; index < PING_SAMPLES; index += 1) {
    try {
      samples.push((await probeLatency(fastest.source, external)).latency);
    } catch (error) {
      if (external.aborted) {
        element.textContent = "已停止";
        throw error;
      }
    }
  }
  if (!samples.length) {
    element.textContent = "超时";
    announce("延迟探测超时");
    return false;
  }
  element.textContent = `${median(samples).toFixed(1)} ms`;
  announce(`延迟 ${element.textContent}`);
  return true;
};

const testDownload = async (
  element: HTMLElement,
  chart: SpeedChart,
  external: AbortSignal,
): Promise<void> => {
  element.textContent = "连接中…";
  announce("正在测试下载速率");
  const controller = new AbortController();
  let started = 0;
  let totalBytes = 0;
  let timer: number | undefined;
  let connectTimeout: number | undefined;
  let measurementTimeout: number | undefined;

  const beginMeasurement = (): void => {
    if (started) return;
    started = performance.now();
    timer = liveSpeed(element, () => totalBytes, started, chart);
    if (connectTimeout !== undefined) window.clearTimeout(connectTimeout);
    measurementTimeout = window.setTimeout(() => controller.abort(), DOWN_MS);
  };

  connectTimeout = window.setTimeout(
    () => controller.abort(),
    CONNECT_TIMEOUT_MS,
  );

  const pull = async (source: string): Promise<void> => {
    const signal = withExternal(controller.signal, external);
    while (!signal.aborted) {
      const url = new URL(source);
      url.searchParams.set("_", crypto.randomUUID());
      const response = await fetchWithTimeout(
        url,
        { signal, cache: "no-store" },
        0,
        true,
      );
      if (!response.ok || !response.body) return;
      const reader = response.body.getReader();
      const cancelReader = (): void => {
        void reader.cancel().catch(() => {});
      };
      signal.addEventListener("abort", cancelReader, { once: true });
      try {
        while (!signal.aborted) {
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;
          const received = value?.byteLength ?? 0;
          if (received > 0) beginMeasurement();
          totalBytes += received;
        }
      } finally {
        signal.removeEventListener("abort", cancelReader);
      }
    }
  };

  try {
    await Promise.allSettled(
      DOWNLOAD_SOURCES.flatMap((source) =>
        Array.from({ length: DOWNLOAD_STREAMS_PER_SOURCE }, () => pull(source)),
      ),
    );
    if (external.aborted) {
      if (!started) element.textContent = "已停止";
      return;
    }
    if (!started) {
      element.textContent = "连接失败";
      announce("下载测速连接失败");
      return;
    }
  } catch (error) {
    if (!isAbort(error)) throw error;
  } finally {
    controller.abort();
    if (connectTimeout !== undefined) clearTimeout(connectTimeout);
    if (measurementTimeout !== undefined) clearTimeout(measurementTimeout);
    if (timer !== undefined) clearInterval(timer);
    if (started) {
      element.textContent = mbps(
        totalBytes,
        Math.min(DOWN_MS, performance.now() - started),
      );
      announce(`下载速率 ${element.textContent}`);
    }
  }
};

const testUpload = async (
  element: HTMLElement,
  chart: SpeedChart,
  external: AbortSignal,
): Promise<void> => {
  element.textContent = "连接中…";
  announce("正在测试上传速率");
  const controller = new AbortController();
  let started = 0;
  let totalBytes = 0;
  const chunk = new Uint8Array(UPLOAD_CHUNK);
  let timer: number | undefined;
  let connectTimeout: number | undefined;
  let measurementTimeout: number | undefined;

  const beginMeasurement = (): void => {
    if (started) return;
    started = performance.now();
    timer = liveSpeed(element, () => totalBytes, started, chart);
    if (connectTimeout !== undefined) window.clearTimeout(connectTimeout);
    measurementTimeout = window.setTimeout(() => controller.abort(), UP_MS);
  };

  connectTimeout = window.setTimeout(
    () => controller.abort(),
    CONNECT_TIMEOUT_MS,
  );

  const uploadOnce = (signal: AbortSignal): Promise<boolean> =>
    new Promise((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }

      const request = new XMLHttpRequest();
      let counted = 0;
      let settled = false;
      const record = (event: ProgressEvent): void => {
        const loaded = Math.min(event.loaded, chunk.byteLength);
        const delta = Math.max(0, loaded - counted);
        if (delta > 0) beginMeasurement();
        totalBytes += delta;
        counted = loaded;
      };
      const finish = (success: boolean): void => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", abort);
        resolve(success);
      };
      const abort = (): void => request.abort();

      request.upload.addEventListener("progress", record);
      request.upload.addEventListener("load", record);
      request.addEventListener(
        "load",
        () => finish(request.status >= 200 && request.status < 300),
        { once: true },
      );
      request.addEventListener("error", () => finish(false), { once: true });
      request.addEventListener("abort", () => finish(false), { once: true });
      signal.addEventListener("abort", abort, { once: true });

      request.open("POST", UPLOAD_URL);
      request.send(chunk);
    });

  const push = async (): Promise<void> => {
    const signal = withExternal(controller.signal, external);
    while (!signal.aborted && (await uploadOnce(signal))) {}
  };

  try {
    await Promise.allSettled(
      Array.from({ length: UPLOAD_STREAMS }, () => push()),
    );
    if (external.aborted) {
      if (!started) element.textContent = "已停止";
      return;
    }
    if (!started) {
      element.textContent = "连接失败";
      announce("上传测速连接失败");
      return;
    }
  } catch (error) {
    if (!isAbort(error)) throw error;
  } finally {
    controller.abort();
    if (connectTimeout !== undefined) clearTimeout(connectTimeout);
    if (measurementTimeout !== undefined) clearTimeout(measurementTimeout);
    if (timer !== undefined) clearInterval(timer);
    if (started) {
      element.textContent = mbps(
        totalBytes,
        Math.min(UP_MS, performance.now() - started),
      );
      announce(`上传速率 ${element.textContent}，测速完成`);
    }
  }
};

export const initSpeed = (): void => {
  const button = el<HTMLButtonElement>("run-speedtest");
  const stopButton = el<HTMLButtonElement>("stop-speedtest");
  const latency = el("latency");
  const download = el("download-speed");
  const upload = el("upload-speed");
  const downloadCanvas = el<HTMLCanvasElement>("download-chart");
  const uploadCanvas = el<HTMLCanvasElement>("upload-chart");
  if (
    !button ||
    !latency ||
    !download ||
    !upload ||
    !downloadCanvas ||
    !uploadCanvas
  )
    return;
  if (button.dataset.bound === "true") return;
  button.dataset.bound = "true";

  const downloadChart = createSpeedChart(
    downloadCanvas,
    "down",
    DOWN_MS / 1_000,
  );
  const uploadChart = createSpeedChart(uploadCanvas, "up", UP_MS / 1_000);
  activeCharts = [downloadChart, uploadChart];

  stopButton?.addEventListener("click", () => {
    activeRun?.abort();
    announce("测速已手动停止");
  });

  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "测速中…";
    if (stopButton) stopButton.hidden = false;

    downloadChart.reset();
    uploadChart.reset();
    download.textContent = "等待中…";
    upload.textContent = "等待中…";

    const resumeBackground = pauseBackgroundNetworkTasks();
    const run = new AbortController();
    activeRun = run;

    try {
      const reachable = await testPing(latency, run.signal);
      if (!reachable || run.signal.aborted) return;
      await testDownload(download, downloadChart, run.signal);
      if (run.signal.aborted) return;
      await testUpload(upload, uploadChart, run.signal);
    } catch (error) {
      if (!isAbort(error)) console.error("Speedtest failed:", error);
    } finally {
      if (activeRun === run) activeRun = null;
      resumeBackground();
      button.disabled = false;
      button.textContent = "重新测速";
      if (stopButton) stopButton.hidden = true;
    }
  });
};
