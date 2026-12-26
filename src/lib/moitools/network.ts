const REQUEST_TIMEOUT_MS = 5_000;

type NetworkTask = (signal: AbortSignal) => Promise<void>;

let speedtestActive = false;
let resumeBackground = Promise.resolve();
let releaseBackground = (): void => {};
let backgroundGeneration = 0;
const activeBackground = new Set<AbortController>();
const activePageRequests = new Set<AbortController>();

const waitForBackgroundWindow = async (): Promise<void> => {
  while (speedtestActive) await resumeBackground;
};

export const fetchWithTimeout = async (
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  keepDuringSpeedtest = false,
): Promise<Response> => {
  if (!keepDuringSpeedtest) await waitForBackgroundWindow();
  const controller = new AbortController();
  const timeout = timeoutMs
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : undefined;
  const signal = init.signal
    ? AbortSignal.any([controller.signal, init.signal])
    : controller.signal;

  if (!keepDuringSpeedtest) activePageRequests.add(controller);

  try {
    return await fetch(input, { ...init, signal });
  } finally {
    activePageRequests.delete(controller);
    if (timeout !== undefined) window.clearTimeout(timeout);
  }
};

export const runBackgroundNetworkTask = (task: NetworkTask): void => {
  const generation = backgroundGeneration;
  void (async (): Promise<void> => {
    while (true) {
      if (generation !== backgroundGeneration) return;
      await waitForBackgroundWindow();
      if (generation !== backgroundGeneration) return;
      const controller = new AbortController();
      activeBackground.add(controller);
      try {
        await task(controller.signal);
        return;
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Background network task failed:", error);
          return;
        }
        if (generation !== backgroundGeneration) return;
      } finally {
        activeBackground.delete(controller);
      }
    }
  })();
};

export const cancelBackgroundNetworkTasks = (): void => {
  backgroundGeneration += 1;
  for (const controller of activeBackground) controller.abort();
};

export const pauseBackgroundNetworkTasks = (): (() => void) => {
  speedtestActive = true;
  resumeBackground = new Promise((resolve) => {
    releaseBackground = resolve;
  });
  for (const controller of activeBackground) controller.abort();
  for (const controller of activePageRequests) controller.abort();

  return () => {
    speedtestActive = false;
    releaseBackground();
  };
};
