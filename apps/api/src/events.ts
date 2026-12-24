import { type Context, liveOrders, watchOrders } from "@twiggy/core";

/** Often enough that no proxy on the way takes a quiet stream for a dead one. */
const HEARTBEAT_MS = 15_000;
/** Vercel ends a request after 120 seconds. Ending it ourselves lets the browser open the next one without an error. */
const LASTS_MS = 100_000;

/**
 * The user's active orders as server-sent events (D78): all of them at first, and again whenever one changes. A new status comes by timer,
 * without the database, so that watching an order costs nothing. The database is read again only when an order is placed or cancelled.
 */
export async function orderEvents(ctx: Omit<Context, "now">, now: () => Date): Promise<Response> {
  const read = (known?: string[]) => liveOrders({ ...ctx, now: now() }, known);
  // Watched before reading, so that nothing gets lost in between.
  let changed = false;
  let onChange = () => {
    changed = true;
  };
  const unwatch = watchOrders(ctx.user.id, () => onChange());
  let live: Awaited<ReturnType<typeof read>>;
  try {
    live = await read();
    while (changed) {
      changed = false;
      live = await read(live.ids);
    }
  } catch (error) {
    unwatch();
    throw error;
  }
  if (!live.next(now())) {
    unwatch();
    return new Response(null, { status: 204 }); // which tells the browser not to come back
  }

  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      const write = (text: string) => controller.enqueue(encoder.encode(`${text}\n\n`));
      let open = true;
      let timer: ReturnType<typeof setTimeout>;
      const heartbeat = setInterval(() => write(":"), HEARTBEAT_MS);
      const end = setTimeout(() => close(), LASTS_MS);
      stop = () => {
        open = false;
        unwatch();
        clearTimeout(timer);
        clearInterval(heartbeat);
        clearTimeout(end);
      };
      const close = () => {
        if (!open) return;
        stop();
        controller.close();
      };
      const send = (moment: Date) => {
        clearTimeout(timer);
        write(`data: ${JSON.stringify(live.at(moment))}`);
        const next = live.next(moment);
        if (!next) return close();
        // A timer may be a moment early, and the status must be the new one.
        timer = setTimeout(() => send(new Date(Math.max(next.getTime(), now().getTime()))), next.getTime() - moment.getTime());
      };

      let reading = Promise.resolve();
      onChange = () => {
        // One after the other, so that an older answer can't come last. After a failure the browser connects again.
        reading = reading
          .then(async () => {
            if (!open) return;
            live = await read(live.ids);
            if (open) send(now());
          })
          .catch(close);
      };
      write("retry: 1000");
      send(now());
    },
    cancel: () => stop(),
  });
  // Without "no-transform", a proxy may hold events back to compress them.
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store, no-transform" } });
}
