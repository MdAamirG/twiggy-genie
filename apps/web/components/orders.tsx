"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AddAll } from "@/components/add-all";
import { Member } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { type ApiError, callApi } from "@/lib/api";
import { rupees } from "@/lib/cart";
import { useLiveOrders } from "@/lib/live-orders";
import { DEMO_NOTE, isDemo } from "@/lib/options";
import { clockTime, day, isActive, type Order, STATUS_NAMES } from "@/lib/order";

export const OrdersPage = () => (
  <Member>
    {(profile) => (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <h1 className="text-5xl leading-[0.95] font-extrabold sm:text-7xl">Your orders</h1>
        {isDemo(profile) && <p className="mt-4 w-fit rounded-lg bg-highlight/45 px-3 py-2">{DEMO_NOTE}</p>}
        <Orders />
      </main>
    )}
  </Member>
);

function Orders() {
  const [orders, setOrders] = useState<Order[]>();
  const [problem, setProblem] = useState<ApiError>();

  const load = useCallback(
    () =>
      callApi<{ orders: Order[] }>("GET", "/api/orders").then((answer) => {
        setOrders(answer.orders);
        setProblem(undefined);
      }, setProblem),
    [],
  );
  useEffect(() => {
    void load();
    const look = () => void (document.visibilityState === "visible" && load());
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [load]);
  useLiveOrders({
    show: (streamed) => {
      const now = new Map(streamed.map((order) => [order.order_id, order]));
      setOrders((before) => before?.map((order) => now.get(order.order_id) ?? order));
      const all = orders ?? [];
      // One that was placed elsewhere, or that ended while we weren't connected.
      if (streamed.some(({ order_id }) => !all.some((order) => order.order_id === order_id)) || all.some((order) => isActive(order) && !now.has(order.order_id))) void load();
    },
    lost: () => void load(),
    active: Boolean(orders?.some(isActive)) && problem?.code !== "UNAUTHORIZED",
  });

  if (!orders) {
    return problem ? (
      <div className="mt-8 space-y-4">
        <FieldError>{problem.message}</FieldError>
        <Button onClick={() => void load()}>Try again</Button>
      </div>
    ) : (
      <p role="status" className="mt-8">
        One moment…
      </p>
    );
  }
  if (orders.length === 0) {
    return (
      <div className="mt-8 space-y-4">
        <p className="text-xl">You haven’t ordered anything yet.</p>
        <Link href="/" className={buttonVariants()}>
          See restaurants
        </Link>
      </div>
    );
  }
  const active = orders.filter(isActive);
  const past = orders.filter((order) => !isActive(order));
  return (
    <>
      <FieldError className="mt-6">{problem?.message}</FieldError>
      {active.length > 0 && <List id="active" title="On their way" orders={active} />}
      {past.length > 0 && <List id="past" title="Earlier" orders={past} />}
    </>
  );
}

const List = ({ id, title, orders }: { id: string; title: string; orders: Order[] }) => (
  <section aria-labelledby={id} className="mt-10">
    <h2 id={id} className="border-b-4 border-primary pb-1 text-2xl font-bold">
      {title}
    </h2>
    <ul>
      {orders.map((order) => (
        <li key={order.order_id} className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 border-b py-5">
          <div className="min-w-0 basis-96 grow">
            <h3 className="font-display text-2xl leading-tight font-bold sm:text-3xl">
              <Link href={`/orders/${order.order_id}`} className="inline-flex min-h-11 items-center rounded-lg text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
                {order.restaurant.name}
              </Link>
            </h3>
            <p className="text-lg">{order.lines.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")}</p>
            <p className="mt-1">
              <strong>{STATUS_NAMES[order.status]}</strong>
              {isActive(order) && order.expected_delivery_at && `, arrives at about ${clockTime(order.expected_delivery_at)}`}
              <span className="text-muted-foreground tabular-nums">
                {" "}
                · {day(order.placed_at)}, {clockTime(order.placed_at)} · {rupees(order.total)}
              </span>
            </p>
          </div>
          {!isActive(order) && (
            <AddAll
              variant="outline"
              lines={order.lines}
              label={
                <>
                  Order again<span className="sr-only"> from {order.restaurant.name}, {day(order.placed_at)}</span>
                </>
              }
            />
          )}
        </li>
      ))}
    </ul>
  </section>
);
