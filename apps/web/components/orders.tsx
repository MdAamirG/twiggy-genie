"use client";

import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AddAll } from "@/components/add-all";
import { DishPhoto } from "@/components/dish-photo";
import { GroupBadge, PeopleRow } from "@/components/people";
import { Member } from "@/components/session";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Ambient, Card, EmptyState, Loading, Page, Skeleton } from "@/components/ui/surface";
import { type ApiError, callApi } from "@/lib/api";
import { rupees } from "@/lib/cart";
import { useLiveOrders } from "@/lib/live-orders";
import { DEMO_NOTE, isDemo } from "@/lib/options";
import { clockTime, day, isActive, type Order, STATUS_NAMES } from "@/lib/order";
import { addedAgain, dishLine, yoursOf } from "@/lib/people";

export const OrdersPage = () => (
  <Member>
    {(profile) => (
      <Page>
        <Ambient />
        <h1 className="type-h1">Your orders</h1>
        {isDemo(profile) && <p className="type-small mt-4 w-fit rounded-md bg-info-soft px-4 py-2 text-info">{DEMO_NOTE}</p>}
        <Orders />
      </Page>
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
      <Loading label="One moment…" className="mt-8 space-y-4">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-32 rounded-lg" />
        ))}
      </Loading>
    );
  }
  if (orders.length === 0) {
    return (
      <EmptyState
        icon={ReceiptText}
        title="You haven’t ordered anything yet"
        actions={
          <>
            <Link href="/" className={buttonVariants()}>
              See restaurants
            </Link>
            <Link href="/chat" className={buttonVariants({ variant: "outline" })}>
              Ask Genie
            </Link>
          </>
        }
      >
        Orders from here, from Genie and from your assistants all show on this page.
      </EmptyState>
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
  <section aria-labelledby={id} className="mt-8">
    <h2 id={id} className="type-h2">
      {title}
    </h2>
    <ul className="mt-4 space-y-4">
      {orders.map((order, index) => (
        <li key={order.order_id} style={{ "--i": index }} className="stagger">
          <Card className="flex flex-wrap items-center gap-x-6 gap-y-4 p-4 transition-shadow hover:shadow-2 sm:p-6">
            <DishPhoto name={(order.people ? yoursOf(order.people) : order.lines)[0]?.name} sizes="80px" className="size-20 max-sm:size-16" />
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="type-h3">
                  <Link href={`/orders/${order.order_id}`} className="inline-flex min-h-8 items-center rounded-sm underline-offset-4 hover:underline">
                    {order.restaurant.name}
                  </Link>
                </h3>
                <Badge tone={order.status === "CANCELLED" ? "danger" : order.status === "DELIVERED" ? "neutral" : "info"}>{STATUS_NAMES[order.status]}</Badge>
                {order.people && <GroupBadge />}
              </div>
              {order.people && <PeopleRow people={order.people} />}
              <p>{order.people ? dishLine(order.people) : order.lines.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")}</p>
              <p className="type-small mt-1 text-muted-foreground tabular-nums">
                {day(order.placed_at)}, {clockTime(order.placed_at)} · <strong className="text-foreground">{rupees(order.total)}</strong>
                {isActive(order) && order.expected_delivery_at && ` · arrives at about ${clockTime(order.expected_delivery_at)}`}
              </p>
            </div>
            {isActive(order) ? (
              <Link href={`/orders/${order.order_id}`} className={buttonVariants()}>
                Track it live
              </Link>
            ) : (
              <AddAll
                variant="outline"
                lines={order.lines}
                done={(added) => order.people && addedAgain(order.people, added)}
                label={
                  <>
                    Order again<span className="sr-only"> from {order.restaurant.name}, {day(order.placed_at)}</span>
                  </>
                }
              />
            )}
          </Card>
        </li>
      ))}
    </ul>
  </section>
);
