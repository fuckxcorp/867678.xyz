export type SpeedPhase = "down" | "up";

interface Sample {
  t: number;
  mbps: number;
}

const Y_DIVISIONS = 5;

const cssVar = (el: HTMLElement, name: string): string =>
  getComputedStyle(el).getPropertyValue(name).trim();

const tickStep = (samples: Sample[]): number => {
  const peak = Math.max(1, ...samples.map((sample) => sample.mbps));
  const step = peak / Y_DIVISIONS;
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const multiples = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
  const multiple = multiples.find((value) => value * magnitude >= step) ?? 10;
  return multiple * magnitude;
};

const line = (
  ctx: CanvasRenderingContext2D,
  samples: Sample[],
  xOf: (t: number) => number,
  yOf: (mbps: number) => number,
  color: string,
): void => {
  const [first] = samples;
  if (!first) return;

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
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
};

export const createSpeedChart = (
  canvas: HTMLCanvasElement,
  durationSeconds: number,
) => {
  const series: Record<SpeedPhase, { color: string; samples: Sample[] }> = {
    down: { color: "--speed-down", samples: [] },
    up: { color: "--speed-up", samples: [] },
  };
  const ctx = canvas.getContext("2d");

  const draw = (): void => {
    if (!ctx) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pad = { x: 48, t: 18, b: 24 };
    if (width <= 2 * pad.x || height <= pad.t + pad.b) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const plotW = width - 2 * pad.x;
    const plotH = height - pad.t - pad.b;
    const xOf = (t: number) => pad.x + (t / durationSeconds) * plotW;
    const gridY = (division: number) =>
      pad.t + (1 - division / Y_DIVISIONS) * plotH;
    const left = xOf(0);
    const right = xOf(durationSeconds);
    const bottom = gridY(0);

    ctx.font = "11px Segoe UI, Roboto, sans-serif";
    ctx.strokeStyle = cssVar(canvas, "--color-border");
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= Y_DIVISIONS; i += 1) {
      ctx.moveTo(left, gridY(i));
      ctx.lineTo(right, gridY(i));
    }

    ctx.fillStyle = cssVar(canvas, "--color-text-muted");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("Mbps", width / 2, 0);
    for (let i = 0; i <= 5; i += 1) {
      const second = (i * durationSeconds) / 5;
      const x = xOf(second);
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, bottom);
      ctx.fillText(`${second}s`, x, bottom + 6);
    }
    ctx.stroke();

    ctx.textBaseline = "middle";
    for (const [phase, { color, samples }] of Object.entries(series)) {
      if (samples.length === 0) continue;
      const step = tickStep(samples);
      const axisColor = cssVar(canvas, color);
      const isDownload = phase === "down";
      ctx.textAlign = isDownload ? "right" : "left";
      ctx.fillStyle = axisColor;
      for (let i = 0; i <= Y_DIVISIONS; i += 1) {
        ctx.fillText(
          String(Number((step * i).toFixed(2))),
          isDownload ? left - 6 : right + 6,
          gridY(i),
        );
      }
      ctx.setLineDash(isDownload ? [] : [5, 4]);
      line(ctx, samples, xOf, (mbps) => gridY(mbps / step), axisColor);
    }
  };

  const add = (phase: SpeedPhase, seconds: number, mbps: number): void => {
    series[phase].samples.push({ t: Math.min(durationSeconds, seconds), mbps });
    draw();
  };

  const reset = (): void => {
    for (const { samples } of Object.values(series)) samples.length = 0;
    draw();
  };

  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  const theme = new MutationObserver(draw);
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
