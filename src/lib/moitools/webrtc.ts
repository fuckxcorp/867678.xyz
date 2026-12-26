import { setText } from "./dom";

const STUN_SERVERS = [
  {
    id: "miwifi",
    host: "stun.miwifi.com",
    url: "stun:stun.miwifi.com:3478",
  },
  {
    id: "bilibili",
    host: "39.107.142.158",
    url: "stun:39.107.142.158:3478",
  },
  {
    id: "cloudflare",
    host: "stun.cloudflare.com",
    url: "stun:stun.cloudflare.com:3478",
  },
  {
    id: "google",
    host: "stun.l.google.com",
    url: "stun:stun.l.google.com:19302",
  },
] as const;

type StunId = (typeof STUN_SERVERS)[number]["id"];
type RtcCtor = typeof RTCPeerConnection;

interface ProbeResult {
  status: string;
  state: "wait" | "ok" | "warn" | "fail";
  host: string[];
  srflx: string[];
}

const HARD_TIMEOUT_MS = 4_000;
const SRFLX_SETTLE_MS = 700;

const CANDIDATE =
  /(?:^|\s)candidate:\S+\s+\d+\s+\S+\s+\d+\s+(\S+)\s+\d+\s+typ\s+(\w+)/i;

const parseCandidate = (
  candidate: RTCIceCandidate,
): { ip: string; type: string } | undefined => {
  const type = candidate.type ?? "";
  const ip = candidate.address ?? "";
  if (ip && type) return { ip, type };

  const match = CANDIDATE.exec(candidate.candidate ?? "");
  if (!match) return undefined;
  return { ip: match[1], type: match[2].toLowerCase() };
};

const unique = (values: Iterable<string>): string[] => [...new Set(values)];

const fail = (status: string): ProbeResult => ({
  status,
  state: "fail",
  host: [],
  srflx: [],
});

const rtcCtor = (): RtcCtor | undefined => {
  if (typeof RTCPeerConnection === "function") return RTCPeerConnection;
  const legacy = (window as Window & { webkitRTCPeerConnection?: RtcCtor })
    .webkitRTCPeerConnection;
  return typeof legacy === "function" ? legacy : undefined;
};

const render = (id: StunId, result: ProbeResult): void => {
  const row = document.getElementById(`stun-${id}`);
  row?.setAttribute("data-state", result.state);
  setText(`stun-${id}-status`, result.status);
  setText(`stun-${id}-host`, result.host.join(", ") || "—");
  setText(`stun-${id}-srflx`, result.srflx.join(", ") || "—");
};

const probeStun = (
  Peer: RtcCtor,
  id: StunId,
  url: string,
  signal: AbortSignal,
): Promise<void> =>
  new Promise((resolve) => {
    let pc: RTCPeerConnection;
    try {
      pc = new Peer({ iceServers: [{ urls: url }] });
    } catch {
      render(id, fail("WebRTC 已禁用"));
      resolve();
      return;
    }

    const host = new Set<string>();
    const srflx = new Set<string>();
    let settled = false;
    let settleTimer: number | undefined;

    const snapshot = (
      status: string,
      state: ProbeResult["state"],
    ): ProbeResult => ({
      status,
      state,
      host: unique(host),
      srflx: unique(srflx),
    });

    const finish = (error?: string): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(hardTimer);
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      pc.onicecandidate = null;
      pc.onicegatheringstatechange = null;
      signal.removeEventListener("abort", onAbort);
      pc.close();

      if (error === "已中断") {
        resolve();
        return;
      }

      if (srflx.size > 0) {
        render(id, snapshot("已连接", "ok"));
      } else if (host.size > 0) {
        render(id, snapshot("无 STUN 响应", "warn"));
      } else if (error === "STUN 超时") {
        render(id, fail("STUN 超时"));
      } else {
        render(id, fail(error || "WebRTC 已禁用"));
      }
      resolve();
    };

    const scheduleEarlySettle = (): void => {
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      // Give dual-stack (IPv4 + IPv6) a brief window, then close without waiting for unreachable interfaces
      settleTimer = window.setTimeout(() => finish(), SRFLX_SETTLE_MS);
    };

    const take = (candidate: RTCIceCandidate | null): void => {
      if (!candidate) {
        finish();
        return;
      }
      const parsed = parseCandidate(candidate);
      if (!parsed?.ip) return;

      let changed = false;
      if (parsed.type === "host" && !host.has(parsed.ip)) {
        host.add(parsed.ip);
        changed = true;
      }
      if (parsed.type === "srflx" && !srflx.has(parsed.ip)) {
        srflx.add(parsed.ip);
        changed = true;
        scheduleEarlySettle();
      }

      if (changed) {
        render(
          id,
          srflx.size > 0
            ? snapshot("已连接", "ok")
            : snapshot("检测中…", "wait"),
        );
      }
    };

    const hardTimer = window.setTimeout(
      () => finish("STUN 超时"),
      HARD_TIMEOUT_MS,
    );
    const onAbort = () => finish("已中断");

    pc.onicecandidate = (event) => take(event.candidate);
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === "complete") take(null);
    };

    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    try {
      pc.createDataChannel("leak");
      void pc
        .createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .catch(() => finish("WebRTC 已禁用"));
    } catch {
      finish("WebRTC 已禁用");
    }
  });

export const initWebrtc = async (signal: AbortSignal): Promise<void> => {
  const root = document.getElementById("webrtc-results");
  if (!root || root.dataset.bound === "true") return;

  for (const server of STUN_SERVERS) {
    render(server.id, {
      status: "检测中…",
      state: "wait",
      host: [],
      srflx: [],
    });
  }

  const Peer = rtcCtor();
  if (!Peer) {
    for (const server of STUN_SERVERS) render(server.id, fail("不支持 WebRTC"));
    root.dataset.bound = "true";
    return;
  }

  // Launch all STUN probes immediately in parallel with progressive rendering
  await Promise.all(
    STUN_SERVERS.map((server) =>
      probeStun(Peer, server.id, server.url, signal),
    ),
  );
  if (signal.aborted) throw signal.reason;
  root.dataset.bound = "true";
};
