import { useEffect, useRef } from "react";
import { isActive, type Order } from "@/lib/order";

/**
 * Calls `show` with the user's active orders at once, and again whenever one of them changes (D78). Changing `nudge` looks again, for when an
 * order may have been placed since. The browser connects again by itself when a stream ends, until no order is active.
 */
export function useLiveOrders(show: (orders: Order[]) => void, nudge: unknown) {
  const latest = useRef(show);
  useEffect(() => {
    latest.current = show;
  });
  useEffect(() => {
    let source: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout>;
    /** Whether an order was on its way when we last heard. If so, a refused connection is a fault, such as a release of the API. */
    let active = false;
    function connect() {
      clearTimeout(retry);
      if (source && source.readyState !== EventSource.CLOSED) return;
      source = new EventSource("/api/events");
      source.onmessage = ({ data }: MessageEvent<string>) => {
        const { orders } = JSON.parse(data) as { orders: Order[] };
        active = orders.some(isActive);
        latest.current(orders);
      };
      source.onerror = () => {
        if (active && source?.readyState === EventSource.CLOSED) retry = setTimeout(connect, 4000);
      };
    }
    const look = () => {
      if (document.visibilityState === "visible") connect();
    };
    connect();
    document.addEventListener("visibilitychange", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      clearTimeout(retry);
      source?.close();
    };
  }, [nudge]);
}
