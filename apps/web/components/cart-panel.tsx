"use client";

import { Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { DishPhoto } from "@/components/dish-photo";
import { Minutes } from "@/components/restaurant-facts";
import { Button } from "@/components/ui/button";
import { type Cart, rupees } from "@/lib/cart";
import { baseOf, sizeOf } from "@/lib/dishes";

type Line = Cart["lines"][number];
/** Missing where the cart is only shown. */
type Change = { change?: (line: Line, quantity: number) => void; busy?: boolean };

/** What is in the cart. Takes only data, so that the chat and the shop share it (D71). */
export function CartPanel({ cart, ...change }: { cart: Cart } & Change) {
  if (cart.lines.length === 0) {
    return (
      <div className="flex animate-rise flex-col items-center gap-3 py-8 text-center text-muted-foreground">
        <ShoppingBag aria-hidden="true" className="size-8" />
        <p className="max-w-56">Your cart is empty. The dishes you add show here with their prices.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">
        From <span className="font-semibold text-foreground">{cart.restaurant?.name}</span>
      </p>
      {cart.eta_min !== undefined && (
        <p className="type-small !mt-1">
          <Minutes value={cart.eta_min} />
        </p>
      )}
      <CartLines cart={cart} photos {...change} />
      {cart.exclusions && cart.exclusions.length > 0 && (
        <p className="type-small flex gap-2 text-muted-foreground">
          <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-success" />
          Also avoiding {cart.exclusions.join(", ").replaceAll("_", " ")}, as said in a chat. This lasts until the cart is empty.
        </p>
      )}
    </div>
  );
}

/** The dishes with their prices, and the total. */
export function CartLines({ cart, photos, change, busy }: { cart: Pick<Cart, "lines" | "total">; photos?: boolean } & Change) {
  return (
    <>
      <ul className="divide-y">
        <AnimatePresence initial={false}>
          {cart.lines.map((line) => (
            <m.li key={line.dish_id} layout="position" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="flex gap-3 py-3">
              {photos && <DishPhoto name={line.name} sizes="48px" className="size-12 rounded-sm" />}
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-3 leading-6 font-semibold">
                  <span className="min-w-0 break-words">{change ? baseOf(line.name) : `${line.quantity} × ${baseOf(line.name)}`}</span>
                  <span className="type-figure shrink-0">{rupees(line.line_total)}</span>
                </div>
                <p className="type-small text-muted-foreground tabular-nums">
                  Size: {sizeOf(line.name)}
                  {line.quantity > 1 && `, ${rupees(line.price)} each`}
                </p>
                {line.blocked_reason && <p className="type-small font-medium text-danger">Can&apos;t be ordered: {line.blocked_reason}</p>}
                {change && <Quantity line={line} change={change} busy={busy} />}
              </div>
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
      <p className="flex items-baseline justify-between border-t border-dashed border-input/60 pt-4">
        <span className="type-h4">Total</span>
        {/* A new total is a new element, so it pops. */}
        <span key={cart.total} className="type-figure animate-pop text-[1.953rem] leading-none">
          {rupees(cart.total)}
        </span>
      </p>
    </>
  );
}

/** A dish that can no longer be ordered can only be removed. */
function Quantity({ line, change, busy }: { line: Line; change: NonNullable<Change["change"]>; busy: boolean | undefined }) {
  const { name, quantity, blocked_reason } = line;
  return (
    <div className="mt-2 flex items-center justify-between">
      {!blocked_reason && <Stepper name={name} quantity={quantity} busy={busy} onSet={(next) => change(line, next)} />}
      <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={busy} focusableWhenDisabled aria-label={`Remove all ${name}`} onClick={() => change(line, 0)}>
        <Trash2 aria-hidden="true" />
      </Button>
    </div>
  );
}

/** One less, how many, one more. */
export function Stepper({ name, quantity, busy, onSet }: { name: string; quantity: number; busy?: boolean; onSet: (quantity: number) => void }) {
  const shared = { variant: "ghost", size: "icon", disabled: busy, focusableWhenDisabled: true, className: "rounded-sm text-link" } as const;
  return (
    <div className="flex w-fit items-center rounded-md border border-input/60 bg-card">
      <Button {...shared} aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`} onClick={() => onSet(quantity - 1)}>
        <Minus aria-hidden="true" />
      </Button>
      <span className="type-figure w-8 text-center">
        <span className="sr-only">Quantity</span>{" "}
        <span key={quantity} className="inline-block animate-pop">
          {quantity}
        </span>
      </span>
      <Button {...shared} aria-label={`One more ${name}`} onClick={() => onSet(quantity + 1)}>
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}
