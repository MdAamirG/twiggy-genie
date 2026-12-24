const watchers = new Map<string, Set<() => void>>();

/** Calls `tell` whenever one of the user's orders is placed or cancelled, from any client. Works because one process serves them all. */
export function watchOrders(userId: string, tell: () => void) {
  const own = watchers.get(userId) ?? new Set();
  watchers.set(userId, own.add(tell));
  return () => {
    own.delete(tell);
    if (own.size === 0 && watchers.get(userId) === own) watchers.delete(userId);
  };
}

/** Call it once the change is saved, or a watcher would read the old state. */
export const orderChanged = (userId: string) => watchers.get(userId)?.forEach((tell) => tell());
