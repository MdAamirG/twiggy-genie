"use client";

import { Bike } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { GroupBadge, PeopleRow } from "@/components/people";
import { Timeline } from "@/components/timeline";
import { buttonVariants } from "@/components/ui/button";
import { type ApiError, callApi } from "@/lib/api";
import { useLiveOrders } from "@/lib/live-orders";
import { clockTime, isActive, newsOf, type Order, STATUS_NAMES } from "@/lib/order";

const orderOf = (id: string) => callApi<Order>("GET", `/api/orders/${id}`).catch(() => undefined);

/**
 * The user's orders that are on their way, from any client, and those that ended while we watched. `onNews` gets one line at each new status,
 * but none for how things stood when an order was first seen. `nudge` changes when an order may have been placed here.
 */
export function useActiveOrders(nudge: unknown, onNews: (text: string, order_id: string) => void) {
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
      if (before && before.status !== order.status) tell.current(newsOf(order), order.order_id);
      known.current.set(order.order_id, order);
    }
    setOrders([...known.current.values()].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || b.placed_at.localeCompare(a.placed_at)));
  }, []);

  /** Finds out whether there is anything to follow. Without an order this costs one request, and no stream is opened. */
  const look = useCallback(async () => {
    try {
      const { orders } = await callApi<{ orders: Order[] }>("GET", "/api/orders");
      setFollowing(orders.some(isActive));
    } catch (thrown) {
      if ((thrown as ApiError).code === "UNAUTHORIZED") setFollowing(false); // anything else passes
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
export function OrderStatus({ orders }: { orders: Order[] }) {
  if (orders.length === 0) {
    return (
      <div className="flex animate-rise flex-col items-center gap-3 py-8 text-center text-muted-foreground">
        <Bike aria-hidden="true" className="size-8" />
        <p className="max-w-56">Nothing is on its way. An order shows here live, from any app you order in.</p>
      </div>
    );
  }
  return (
    <ul className="space-y-6">
      {orders.map((order) => (
        <li key={order.order_id} className="animate-rise space-y-4">
          <p>
            <strong className="type-h3 block">{STATUS_NAMES[order.status]}</strong>
            <span className="text-muted-foreground">
              {order.restaurant.name}
              {isActive(order) && order.expected_delivery_at && `, arrives at about ${clockTime(order.expected_delivery_at)}`}
            </span>
          </p>
          {order.people && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <GroupBadge />
              <PeopleRow people={order.people} />
            </div>
          )}
          {isActive(order) && <Timeline order={order} />}
          <Link href={`/orders/${order.order_id}`} className={buttonVariants({ variant: "secondary", className: "w-full" })}>
            {isActive(order) ? "Track it on the map" : "See this order"}
            <span className="sr-only"> from {order.restaurant.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
