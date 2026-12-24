"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CartLines } from "@/components/cart-panel";
import { Dialog } from "@/components/dialog";
import { Member } from "@/components/session";
import { RiderMap } from "@/components/rider-map";
import { Timeline } from "@/components/timeline";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { type ApiError, callApi } from "@/lib/api";
import { useLiveOrders } from "@/lib/live-orders";
import { canCancel, clockTime, day, isActive, type Order, type Route, STATUS_NAMES } from "@/lib/order";

export const OrderPage = ({ id }: { id: string }) => <Member>{() => <OrderOf id={id} />}</Member>;

function OrderOf({ id }: { id: string }) {
  const [order, setOrder] = useState<Order>();
  const [route, setRoute] = useState<Route>();
  const [problem, setProblem] = useState<ApiError>();
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);

  /** How many times the order was set, so that a slow answer can't replace a newer state. */
  const version = useRef(0);
  const show = useCallback((next: Order) => {
    version.current++;
    setOrder(next);
    setProblem(undefined);
  }, []);
  const load = useCallback(() => {
    const before = version.current;
    return callApi<Order>("GET", `/api/orders/${encodeURIComponent(id)}`).then((next) => {
      if (version.current === before) show(next);
    }, setProblem);
  }, [id, show]);
  useEffect(() => {
    void load();
    const look = () => void (document.visibilityState === "visible" && load());
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [load]);
  useLiveOrders({
    show: (orders) => {
      const now = orders.find(({ order_id }) => order_id === id);
      if (now) {
        show(now);
        setRoute(now.route);
      }
      else void load(); // it ended while we weren't connected, and another one is active
    },
    lost: () => void load(),
    active: order !== undefined && isActive(order) && problem?.code !== "UNAUTHORIZED",
  });

  async function cancel() {
    if (cancelling) return;
    setCancelling(true);
    setRefusal(undefined);
    try {
      show(await callApi<Order>("POST", `/api/orders/${encodeURIComponent(id)}/cancel`));
    } catch (thrown) {
      const { code, message } = thrown as ApiError;
      setRefusal(code === "CANNOT_CANCEL" ? "It’s too late to cancel: the food is already on its way." : message);
      void load();
    }
    setCancelling(false);
    setAsking(false);
  }

  if (!order) {
    const missing = problem?.code === "ORDER_NOT_FOUND";
    return (
      <main className="mx-auto w-full max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        {!problem && <p role="status">Finding your order…</p>}
        {problem && (
          <>
            <FieldError>{missing ? "We couldn’t find that order." : problem.message}</FieldError>
            <div className="flex gap-2">
              {!missing && <Button onClick={() => {
                    setProblem(undefined);
                    void load();
                  }}>Try again</Button>}
              <Link href="/" className={buttonVariants({ variant: "outline" })}>
                See restaurants
              </Link>
            </div>
          </>
        )}
      </main>
    );
  }

  const { status, restaurant, placed_at, expected_delivery_at, address, simulation_note } = order;
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
      <p className="text-muted-foreground">
        From{" "}
        <Link href={`/restaurants/${restaurant.id}`} className="font-semibold text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">
          {restaurant.name}
        </Link>
        , {day(placed_at)}
      </p>
      <h1 ref={heading} tabIndex={-1} className="mt-1 max-w-[14ch] text-5xl leading-[0.95] font-extrabold outline-none sm:text-7xl">
        <span role="status">{STATUS_NAMES[status]}</span>
      </h1>
      <p className="mt-3 text-xl">
        {status === "CANCELLED" && "Nothing will be delivered."}
        {status === "DELIVERED" && "Enjoy your meal."}
        {expected_delivery_at && status !== "DELIVERED" && (
          <>
            Arrives at about <strong className="tabular-nums">{clockTime(expected_delivery_at)}</strong>
          </>
        )}
      </p>
      <div className="mt-8 grid gap-x-16 gap-y-10 md:grid-cols-2">
        <section aria-labelledby="progress">
          <h2 id="progress" className="mb-5 border-b-4 border-primary pb-1 text-xl font-bold">
            Progress
          </h2>
          <Timeline order={order} />
          {canCancel(order) && (
            <Button variant="outline" className="mt-6" onClick={() => setAsking(true)}>
              Cancel order
            </Button>
          )}
          <FieldError className="mt-4">{problem?.code === "UNAUTHORIZED" ? problem.message : refusal}</FieldError>
          {simulation_note && <p className="mt-6 max-w-[52ch] text-sm text-muted-foreground">Simulated delivery: the clock runs faster than in real life.</p>}
        </section>
        <section aria-labelledby="bill">
          <h2 id="bill" className="mb-3 border-b-4 border-primary pb-1 text-xl font-bold">
            What you ordered
          </h2>
          <CartLines cart={order} />
          <p className="mt-4">
            <span className="block text-muted-foreground">Delivery address</span>
            {address}
          </p>
        </section>
      </div>
      {route && isActive(order) && (
        <div className="mt-10">
          <RiderMap route={route} hasLeft={status === "OUT_FOR_DELIVERY"} />
        </div>
      )}
      <Dialog
        title="Cancel this order?"
        open={asking}
        onClose={() => {
          setAsking(false);
          if (status === "CANCELLED") heading.current?.focus(); // the button that opened this is gone
        }}
      >
        <p className="text-lg">{restaurant.name} won’t deliver it. The dishes don’t go back into your cart.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button disabled={cancelling} focusableWhenDisabled onClick={() => void cancel()}>
            Cancel order
          </Button>
          <Button variant="outline" onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </main>
  );
}
