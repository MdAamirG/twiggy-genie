import { AppError } from "./errors.ts";

const waitASecond = (_ends: Date, seconds: number) => `Too many requests. Wait ${seconds} seconds, then try again.`;

/**
 * Counts calls in memory, which is enough for one server (D27). A key's window, a minute unless said otherwise, starts with its
 * first call. The returned function throws once a key is over its limit.
 */
export function createLimiter(now: () => Date, windowMs = 60_000, messageOf = waitASecond) {
  const windows = new Map<string, { count: number; ends: number }>();

  return (key: string, limit: number) => {
    const time = now().getTime();
    // All windows are equally long, so the oldest come first and memory only holds the last window.
    for (const [old, { ends }] of windows) {
      if (time < ends) break;
      windows.delete(old);
    }
    const window = windows.get(key) ?? { count: 0, ends: time + windowMs };
    windows.set(key, window);
    if (++window.count <= limit) return;
    const retry_after_s = Math.ceil((window.ends - time) / 1000);
    throw new AppError("RATE_LIMITED", messageOf(new Date(window.ends), retry_after_s), { retry_after_s });
  };
}
