import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { type Cart, countOf, rupees } from "@/lib/cart";
import { clockTime } from "@/lib/order";

export type Placed = Pick<Cart, "lines" | "total" | "restaurant"> & { order_id: string; expected_delivery_at: string };

/** Takes the place of the preview once the order is in: the tick is drawn, and the way to the live map stands next to it. */
export const PlacedCard = ({ order }: { order: Placed }) => (
  <section aria-label="Order placed" className="max-w-lg animate-pop rounded-lg border border-success/40 bg-success-soft p-6">
    <div className="flex items-center gap-4">
      <span aria-hidden="true" className="grid size-12 shrink-0 animate-pop place-items-center rounded-full bg-success text-card [animation-delay:120ms]">
        <Check className="size-6" strokeWidth={3} />
      </span>
      <div className="min-w-0">
        <h2 className="type-h3">Order placed</h2>
        <p className="text-muted-foreground">
          {countOf(order)} from {order.restaurant?.name}
        </p>
      </div>
    </div>
    <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
      <p>
        Arrives by <strong className="type-figure text-xl">{clockTime(order.expected_delivery_at)}</strong>
        <span className="block text-muted-foreground">{rupees(order.total)}, simulated</span>
      </p>
      <Link href={`/orders/${order.order_id}`} className={buttonVariants()}>
        Track it live <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  </section>
);
