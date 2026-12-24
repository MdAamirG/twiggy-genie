"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Timeline } from "@/components/timeline";
import { type ApiError, callApi } from "@/lib/api";
import { useLiveOrders } from "@/lib/live-orders";
import { clockTime, isActive, newsOf, type Order, STATUS_NAMES } from "@/lib/order";

type Latest = Order & { other_active_orders?: { order_id: string }[] };
const orderOf = (id: string) => callApi<Order>("GET", `/api/orders/${id}`).catch(() => undefined);

/**
 * The user's orders that are on their way, from any client, and those that ended while we watched. `onNews` gets one line at each new status,
 * but none for how things stood when an order was first seen. `nudge` changes when an order may have been placed here.
 */
export function useActiveOrders(nudge: unknown, onNews: (text: string) => void) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [following, setFollowing] = useState(false);
  const known = useRef(new Map<string, Order>());
  const tell = useRef(onNews);
  useEffect(() => {
    tell.current = onNews;
  });

  const learn = useCallback((seen: Order[]) => {
    for (const order of seen) {
      const before = known.current.get(order.order_id);
      if (before && !isActive(before)) continue; // a late answer
      if (before && before.status !== order.status) tell.current(newsOf(order));
      known.current.set(order.order_id, order);
    }
    setOrders([...known.current.values()].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || b.placed_at.localeCompare(a.placed_at)));
  }, []);

  /** Finds out whether there is anything to follow. Without an order this costs one request, and no stream is opened. */
  const look = useCallback(async () => {
    try {
      const { other_active_orders = [], ...latest } = await callApi<Latest>("GET", "/api/orders/latest");
      setFollowing(isActive(latest) || other_active_orders.length > 0);
    } catch (thrown) {
      const { code } = thrown as ApiError;
      if (code === "ORDER_NOT_FOUND" || code === "UNAUTHORIZED") setFollowing(false); // anything else passes
    }
  }, []);
  /** Orders that a stream no longer has ended while we weren't connected. */
  const missed = useCallback(
    async (streamed: Order[]) => {
      const gone = [...known.current.values()].filter((order) => isActive(order) && !streamed.some(({ order_id }) => order_id === order.order_id));
      learn((await Promise.all(gone.map(({ order_id }) => orderOf(order_id)))).filter((order) => order !== undefined));
    },
    [learn],
  );

  useEffect(() => void look(), [look, nudge]);
  useEffect(() => {
    const onReturn = () => void (document.visibilityState === "visible" && look());
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [look]);
  useLiveOrders({
    show: (streamed) => {
      learn(streamed);
      void missed(streamed);
      if (!streamed.some(isActive)) setFollowing(false);
    },
    lost: () => {
      void missed([]);
      void look();
    },
    active: following,
  });
  return orders;
}

/** Where each order is. Those on their way come first, with their timelines. */
export const OrderStatus = ({ orders }: { orders: Order[] }) => (
  <ul className="space-y-6">
    {orders.map((order) => (
      <li key={order.order_id} className="space-y-3">
        <p>
          <strong className="block font-display text-2xl leading-tight">{STATUS_NAMES[order.status]}</strong>
          {order.restaurant.name}
          {isActive(order) && order.expected_delivery_at && `, arrives at about ${clockTime(order.expected_delivery_at)}`}
        </p>
        {isActive(order) && <Timeline order={order} />}
        <Link
          href={`/orders/${order.order_id}`}
          className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          See this order<span className="sr-only"> from {order.restaurant.name}</span>
        </Link>
      </li>
    ))}
  </ul>
);
