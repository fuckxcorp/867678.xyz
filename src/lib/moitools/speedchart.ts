type SpeedPhase = "down" | "up";

interface Sample {
  t: number;
  mbps: number;
}

const Y_DIVISIONS = 4;

const tickStep = (samples: Sample[]): number => {
  const peak = Math.max(1, ...samples.map((sample) => sample.mbps));
  const step = peak / Y_DIVISIONS;
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const multiples = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
  const multiple = multiples.find((value) => value * magnitude >= step) ?? 10;
  return multiple * magnitude;
};

const drawCurve = (
  ctx: CanvasRenderingContext2D,
  samples: Sample[],
  xOf: (t: number) => number,
  yOf: (mbps: number) => number,
  bottomY: number,
  color: string,
): void => {
  const [first] = samples;
  if (!first) return;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(xOf(first.t), bottomY);
  ctx.lineTo(xOf(first.t), yOf(first.mbps));
  for (const sample of samples.slice(1)) {
    ctx.lineTo(xOf(sample.t), yOf(sample.mbps));
  }
  const last = samples[samples.length - 1];
  ctx.lineTo(xOf(last.t), bottomY);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 18, 0, bottomY);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "transparent");
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(xOf(first.t), yOf(first.mbps));
  if (samples.length === 1) {
    ctx.lineTo(xOf(first.t) + 3, yOf(first.mbps));
  } else {
    for (const sample of samples.slice(1)) {
      ctx.lineTo(xOf(sample.t), yOf(sample.mbps));
    }
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.25;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
};

export const createSpeedChart = (
  canvas: HTMLCanvasElement,
  phase: SpeedPhase,
  durationSeconds: number,
) => {
  const samples: Sample[] = [];
  const ctx = canvas.getContext("2d");

  let cachedW = 0;
  let cachedH = 0;
  let cachedDpr = 0;
  let colors = {
    border: "",
    muted: "",
    line: "",
  };

  const syncColors = (): void => {
    const style = getComputedStyle(canvas);
    colors = {
      border: style.getPropertyValue("--color-border").trim(),
      muted: style.getPropertyValue("--color-text-muted").trim(),
      line: style
        .getPropertyValue(phase === "down" ? "--speed-down" : "--speed-up")
        .trim(),
    };
  };

  const syncSize = (): { width: number; height: number } => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (width !== cachedW || height !== cachedH || dpr !== cachedDpr) {
      cachedW = width;
      cachedH = height;
      cachedDpr = dpr;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }
    return { width, height };
  };

  const draw = (): void => {
    if (!ctx) return;
    const { width, height } = syncSize();
    const pad = { l: 48, r: 14, t: 18, b: 24 };
    if (width <= pad.l + pad.r || height <= pad.t + pad.b) return;

    ctx.setTransform(cachedDpr, 0, 0, cachedDpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const plotW = width - pad.l - pad.r;
    const plotH = height - pad.t - pad.b;
    const firstSampleTime = samples[0]?.t ?? 0;
    const xMax = Math.max(1, durationSeconds - firstSampleTime);
    const xOf = (t: number) => pad.l + (t / xMax) * plotW;
    const gridY = (division: number) =>
      pad.t + (1 - division / Y_DIVISIONS) * plotH;
    const left = xOf(0);
    const right = xOf(xMax);
    const bottom = gridY(0);

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (let i = 1; i <= Y_DIVISIONS; i += 1) {
      ctx.moveTo(left, gridY(i));
      ctx.lineTo(right, gridY(i));
    }
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(right, bottom);
    ctx.stroke();

    ctx.fillStyle = colors.muted;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("Mbps", 4, 2);

    ctx.textAlign = "center";
    for (let second = 0; second <= xMax; second += 2) {
      const x = xOf(second);
      ctx.fillText(`${second}s`, x, bottom + 6);
    }

    if (samples.length === 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font =
        "12px -apple-system, BlinkMacSystemFont, PingFang SC, sans-serif";
      ctx.fillText(
        "点击“开始测速”后实时绘制曲线",
        left + plotW / 2,
        pad.t + plotH / 2,
      );
      return;
    }

    const step = tickStep(samples);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let i = 0; i <= Y_DIVISIONS; i += 1) {
      ctx.fillText(String(Number((step * i).toFixed(1))), left - 8, gridY(i));
    }
    drawCurve(
      ctx,
      samples,
      (t) => xOf(t - firstSampleTime),
      (mbps) => gridY(mbps / step),
      bottom,
      colors.line,
    );
  };

  const add = (seconds: number, mbps: number): void => {
    samples.push({ t: Math.min(durationSeconds, seconds), mbps });
    draw();
  };

  const reset = (): void => {
    samples.length = 0;
    draw();
  };

  const onTheme = (): void => {
    syncColors();
    draw();
  };

  syncColors();
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  const theme = new MutationObserver(onTheme);
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  draw();

  const destroy = (): void => {
    observer.disconnect();
    theme.disconnect();
  };

  return { add, reset, destroy };
};
