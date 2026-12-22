import { AppError } from "./errors.ts";

const WINDOW_MS = 60_000;

/**
 * Counts calls in memory, which is enough for one server (D27). A key's minute starts with its first call. The returned
 * function throws once a key is over its limit.
 */
export function createLimiter(now: () => Date) {
  const windows = new Map<string, { count: number; ends: number }>();

  return (key: string, limit: number) => {
    const time = now().getTime();
    // All windows are equally long, so the oldest come first and memory only holds the last minute.
    for (const [old, { ends }] of windows) {
      if (time < ends) break;
      windows.delete(old);
    }
    const window = windows.get(key) ?? { count: 0, ends: time + WINDOW_MS };
    windows.set(key, window);
    if (++window.count <= limit) return;
    const retry_after_s = Math.ceil((window.ends - time) / 1000);
    throw new AppError("RATE_LIMITED", `Too many requests. Wait ${retry_after_s} seconds, then try again.`, { retry_after_s });
  };
}
