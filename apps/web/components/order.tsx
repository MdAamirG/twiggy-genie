"use client";

import { cn } from "cn";
import { CloudOff, MapPin, PartyPopper, ReceiptText, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AddAll } from "@/components/add-all";
import { CartLines } from "@/components/cart-panel";
import { Dialog } from "@/components/dialog";
import { GroupBadge, PeopleLines } from "@/components/people";
import { Member } from "@/components/session";
import { RiderMap } from "@/components/rider-map";
import { Log, StageBar } from "@/components/timeline";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Ambient, Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { type ApiError, callApi } from "@/lib/api";
import { useLiveOrders } from "@/lib/live-orders";
import { canCancel, clockTime, day, isActive, type Order, type Route, STATUS_NAMES } from "@/lib/order";
import { addedAgain, type Person } from "@/lib/people";
import type { Point } from "@/lib/ride";

export const OrderPage = ({ id }: { id: string }) => <Member>{() => <OrderOf id={id} />}</Member>;

function OrderOf({ id }: { id: string }) {
  const [order, setOrder] = useState<Order>();
  /** Null when the order can't be shown on a map. */
  const [route, setRoute] = useState<Route | null>();
  const [ahead, setAhead] = useState(0);
  const [path, setPath] = useState<Point[]>();
  /** Null when it isn't a group order, or when that can't be told. */
  const [people, setPeople] = useState<Person[] | null>();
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
        // Gone once it is delivered, but then the map still shows the rider at the door.
        setRoute((before) => now.route ?? before ?? null);
        if (now.route) setAhead(Date.now() - Date.parse(now.route.now));
      }
      else void load(); // it ended while we weren't connected, and another one is active
    },
    lost: () => void load(),
    active: order !== undefined && isActive(order) && problem?.code !== "UNAUTHORIZED",
  });

  // Who ordered what never changes once it is ordered.
  useEffect(() => {
    let current = true;
    const found = (next: Person[] | null) => current && setPeople(next);
    void callApi<{ people?: Person[] }>("GET", `/api/orders/${encodeURIComponent(id)}/people`).then((answer) => found(answer.people ?? null), () => found(null));
    return () => {
      current = false;
    };
  }, [id]);

  // The way by road, once the rider is on it. Without one they go straight.
  const riding = order?.status === "OUT_FOR_DELIVERY";
  useEffect(() => {
    if (!riding) return;
    let current = true;
    const found = (next: Point[]) => current && setPath(next);
    void callApi<{ path: Point[] }>("GET", `/api/orders/${encodeURIComponent(id)}/route`).then((answer) => found(answer.path), () => found([]));
    return () => {
      current = false;
    };
  }, [riding, id]);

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
    return problem ? (
      <main className="flex-1">
        <EmptyState
          icon={missing ? ReceiptText : CloudOff}
          title={missing ? "We couldn’t find that order" : "The order didn’t open"}
          actions={
            <>
              {!missing && (
                <Button
                  onClick={() => {
                    setProblem(undefined);
                    void load();
                  }}
                >
                  Try again
                </Button>
              )}
              <Link href="/" className={buttonVariants({ variant: "outline" })}>
                See restaurants
              </Link>
            </>
          }
        >
          {!missing && problem.message}
        </EmptyState>
      </main>
    ) : (
      <main className="flex-1">
        <p role="status" className="sr-only">
          Finding your order…
        </p>
        <Skeleton className="h-(--map) rounded-none" />
      </main>
    );
  }

  const { status, restaurant, placed_at, expected_delivery_at, address, simulation_note } = order;
  const active = isActive(order);
  const onMap = status !== "CANCELLED" && (route ? true : active && route === undefined);
  const headline = (
    <div className={cn("space-y-4", onMap && "glass rounded-xl p-6 max-md:p-4 md:w-88")}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 ref={heading} tabIndex={-1} className={onMap ? "type-h3" : "type-h1"}>
            <span aria-live="polite">{STATUS_NAMES[status]}</span>
          </h1>
          <p className="text-muted-foreground">
            {status === "CANCELLED" && "Nothing will be delivered."}
            {status === "DELIVERED" && "Enjoy your meal."}
            {expected_delivery_at && status !== "DELIVERED" && (
              <>
                From {restaurant.name}, at about <strong className="text-foreground tabular-nums">{clockTime(expected_delivery_at)}</strong>
              </>
            )}
          </p>
        </div>
        {status === "DELIVERED" && <PartyPopper aria-hidden="true" className="size-8 shrink-0 animate-pop text-(--twig)" />}
        {active && route && <Countdown until={route.arrives_at} ahead={ahead} />}
      </div>
      {status !== "CANCELLED" && <StageBar order={order} />}
    </div>
  );
  const again = !active && (
    <section aria-labelledby="again" className="space-y-3">
      <h2 id="again" className="type-h3">
        Hungry again?
      </h2>
      <p className="text-muted-foreground">The same dishes go into your cart, each checked again for you.</p>
      <AddAll lines={order.lines} label="Order again" done={(added) => (people ? addedAgain(people, added) : undefined)} />
    </section>
  );
  return (
    <main className="flex flex-1 flex-col">
      {onMap && (
        <div className="relative h-(--map) overflow-hidden border-b bg-secondary">
          {route ? <RiderMap route={route} path={path} status={status} ahead={ahead} /> : <Skeleton className="absolute inset-0 rounded-none" />}
          <div className="absolute inset-x-4 bottom-4 z-10 md:top-1/2 md:bottom-auto md:left-6 md:w-fit md:-translate-y-1/2 xl:left-[max(1.5rem,calc(50%-31rem))]">{headline}</div>
        </div>
      )}
      <div className="relative mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
        <Ambient />
        {!onMap && (
          <div className="mb-8 grid items-start gap-6 md:grid-cols-2">
            {headline}
            {again && <Card className="p-6">{again}</Card>}
          </div>
        )}
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Card className="space-y-4 p-6">
            <h2 className="type-h3">So far</h2>
            <Log order={order} />
            {onMap && again && <div className="border-t pt-4">{again}</div>}
            {canCancel(order) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
                <Button variant="destructive" onClick={() => setAsking(true)}>
                  <X aria-hidden="true" /> Cancel order
                </Button>
                <p className="type-small text-muted-foreground">Free until the rider leaves.</p>
              </div>
            )}
            <FieldError>{problem?.code === "UNAUTHORIZED" ? problem.message : refusal}</FieldError>
            {simulation_note && <p className="type-small text-muted-foreground">Simulated delivery: the clock runs faster than in real life.</p>}
            {route?.approximate && <p className="type-small text-muted-foreground">We don’t know your exact spot, so home is shown in the centre of {route.city}.</p>}
          </Card>
          <section aria-labelledby="bill" className="receipt space-y-4 bg-card p-6 pb-10">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 id="bill" className="type-h3">
                  {people ? "What everyone ordered" : "What you ordered"}
                </h2>
                {people && <GroupBadge />}
              </div>
              <p className="text-muted-foreground">
                From{" "}
                <Link href={`/restaurants/${restaurant.id}`} className="rounded-sm font-semibold text-link underline underline-offset-4">
                  {restaurant.name}
                </Link>
                , {day(placed_at)}
              </p>
            </div>
            {people === undefined ? <Skeleton className="h-32" /> : people ? <PeopleLines people={people} total={order.total} /> : <CartLines cart={order} photos />}
            <p className="flex gap-3 border-t border-dashed border-input/60 pt-4">
              <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <span>
                <span className="sr-only">Delivery address: </span>
                {address}
              </span>
            </p>
          </section>
        </div>
      </div>
      <Dialog
        title="Cancel this order?"
        open={asking}
        onClose={() => {
          setAsking(false);
          if (status === "CANCELLED") heading.current?.focus(); // the button that opened this is gone
        }}
      >
        <p>{restaurant.name} won’t deliver it. The dishes don’t go back into your cart.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="destructive" loading={cancelling} onClick={() => void cancel()}>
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

/** The real time that is left. The words beside it say when, so screen readers aren't told every second. */
function Countdown({ until, ahead }: { until: string; ahead: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((Date.parse(until) - now + ahead) / 1000));
  const minutes = Math.floor(seconds / 60);
  return (
    <p aria-hidden="true" className="shrink-0 text-right">
      <span className="type-figure block text-4xl leading-none text-link">{minutes < 60 ? `${minutes}:${String(seconds % 60).padStart(2, "0")}` : minutes}</span>
      <span className="type-caption text-muted-foreground">{minutes < 60 ? "to your door" : "min to your door"}</span>
    </p>
  );
}
