import { useEffect, useRef } from "react";
import type { Order } from "@/lib/order";

type Watch = {
  /** Gets the user's active orders at once, and again whenever one of them changes. */
  show: (orders: Order[]) => void;
  /** The stream was refused. Looks up what became of the order, since it may have ended meanwhile. */
  lost: () => void;
  /** Whether there is an order to follow. */
  active: boolean;
};

/** Follows the user's orders live (D78). The browser connects again by itself when a stream ends. After a refusal, such as during a release, we do. */
export function useLiveOrders({ show, lost, active }: Watch) {
  const latest = useRef({ show, lost });
  useEffect(() => {
    latest.current = { show, lost };
  });
  useEffect(() => {
    if (!active) return;
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout>;
    function connect() {
      clearTimeout(retry);
      source = new EventSource("/api/events");
      source.onmessage = ({ data }: MessageEvent<string>) => latest.current.show((JSON.parse(data) as { orders: Order[] }).orders);
      source.onerror = () => {
        if (source.readyState !== EventSource.CLOSED) return;
        clearTimeout(retry);
        retry = setTimeout(() => {
          latest.current.lost();
          connect();
        }, 4000);
      };
    }
    connect();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, [active]);
}
