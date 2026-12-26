const requests = new Map<string, Promise<string>>();
const MAX_CONCURRENCY = 4;

let activeCount = 0;
const waitQueue: (() => void)[] = [];

const acquireSlot = async (): Promise<void> => {
  if (activeCount < MAX_CONCURRENCY) {
    activeCount += 1;
    return;
  }
  await new Promise<void>((resolve) => waitQueue.push(resolve));
  activeCount += 1;
};

const releaseSlot = (): void => {
  activeCount = Math.max(0, activeCount - 1);
  const next = waitQueue.shift();
  next?.();
};

const describeError = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);
  const code = (error.cause as { code?: string } | undefined)?.code;
  if (code) return code;
  return error.name === "Error"
    ? error.message
    : `${error.name}: ${error.message}`;
};

async function load(url: string): Promise<string> {
  await acquireSlot();
  try {
    let lastError: unknown;

    for (let attempt = 1; attempt <= 4; attempt++) {
      const startedAt = Date.now();
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(8_000),
          headers: {
            "User-Agent": "867678.xyz-builder",
          },
        });

        if (response.status === 404) {
          throw new Error("404 Not Found");
        }

        if (!response.ok) {
          throw new Error(
            response.statusText
              ? `${response.status} ${response.statusText}`
              : String(response.status),
          );
        }

        const markdown = await response.text();
        console.info(`✓ ${url} (${Date.now() - startedAt}ms)`);
        return markdown;
      } catch (error) {
        lastError = error;
        const isNotFound =
          error instanceof Error && error.message === "404 Not Found";
        const retrying = !isNotFound && attempt < 4;
        console.warn(
          `✗ ${url} attempt ${attempt}/4 failed (${describeError(error)})${retrying ? ", retrying" : ""}`,
        );
        if (!retrying) break;
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
      }
    }

    throw new Error(`Failed to load Markdown from ${url}`, {
      cause: lastError,
    });
  } finally {
    releaseSlot();
  }
}

export function getMd(url: string): Promise<string> {
  const pending = requests.get(url) ?? load(url);
  requests.set(url, pending);
  return pending;
}
