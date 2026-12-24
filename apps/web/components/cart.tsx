"use client";

import Link from "next/link";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CartPanel } from "@/components/cart-panel";
import { Dialog } from "@/components/dialog";
import { useSession } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { type ApiError, callApi } from "@/lib/api";
import { type Cart, countOf, refusalOf, rupees } from "@/lib/cart";

type CartState = {
  /** Undefined until it is known. */
  cart: Cart | undefined;
  setCart: (cart: Cart) => void;
  refresh: () => Promise<void>;
  openCart: () => void;
};
const CartContext = createContext<CartState | undefined>(undefined);
export const useCart = () => useContext(CartContext)!;

/** The one cart of the user, which Genie and other assistants change too. So it is read again whenever the page is looked at. */
export function CartProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession();
  const [cart, setState] = useState<Cart>();
  const user = profile?.email;
  /** Numbers the calls, so that the answer of an older one can't replace that of a newer one. */
  const calls = useRef({ begun: 0, shown: 0 });
  const show = useCallback((next: Cart, call: number) => {
    if (call < calls.current.shown) return;
    calls.current.shown = call;
    setState(next);
  }, []);
  const setCart = useCallback((next: Cart) => show(next, ++calls.current.begun), [show]);

  /** If this fails, the cart shown stays the last one known. */
  const refresh = useCallback(async () => {
    const call = ++calls.current.begun;
    const next = await callApi<Cart>("GET", "/api/cart").catch(() => undefined);
    if (next) show(next, call);
  }, [show]);
  useEffect(() => {
    if (!user) return;
    void refresh();
    const look = () => void (document.visibilityState === "visible" && refresh());
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [user, refresh]);

  const [open, setOpen] = useState(false);
  const openCart = useCallback(() => {
    setOpen(true);
    void refresh();
  }, [refresh]);

  return (
    <CartContext value={{ cart, setCart, refresh, openCart }}>
      {children}
      <Dialog title="Your cart" open={open} onClose={() => setOpen(false)} className="mr-0 h-dvh max-h-none w-[min(28rem,100%)] rounded-none sm:rounded-l-xl">
        <CartDrawer onLeave={() => setOpen(false)} />
      </Dialog>
    </CartContext>
  );
}

/** What is in the cart, at the bottom of the shop's pages. */
export function CartBar() {
  const { cart, openCart } = useCart();
  return (
    <div className="sticky bottom-0 z-10">
      <span role="status" className="sr-only">
        {cart && cart.lines.length > 0 && `Cart: ${countOf(cart)}, ${rupees(cart.total)}`}
      </span>
      {cart && cart.lines.length > 0 && (
        <Button
          className="mx-auto mb-4 flex h-auto w-[calc(100%-2rem)] max-w-2xl justify-between gap-4 rounded-xl px-4 py-3 text-lg hover:bg-[color-mix(in_oklch,var(--primary),white_12%)]"
          onClick={openCart}
        >
          <span className="min-w-0 truncate">
            <span className="font-semibold underline underline-offset-4">See cart</span>: {countOf(cart)} from {cart.restaurant?.name}
          </span>
          <strong className="font-display text-2xl leading-none tabular-nums">{rupees(cart.total)}</strong>
        </Button>
      )}
    </div>
  );
}

/** The cart, to look at and correct. */
function CartDrawer({ onLeave }: { onLeave: () => void }) {
  const { cart, setCart, refresh } = useCart();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const top = useRef<HTMLDivElement>(null);

  async function change({ dish_id, name }: Cart["lines"][number], quantity: number) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const next = await callApi<Cart>("POST", "/api/cart/items", { dish_id, mode: "set", quantity });
      setCart(next);
      if (!next.lines.some((line) => line.dish_id === dish_id)) top.current?.focus(); // the button that was pressed is gone
    } catch (thrown) {
      setError(refusalOf(thrown as ApiError, name));
      void refresh();
    }
    setBusy(false);
  }

  return (
    <div ref={top} tabIndex={-1} className="space-y-5 outline-none">
      {cart ? <CartPanel cart={cart} change={(line, quantity) => void change(line, quantity)} busy={busy} /> : <p role="status">Opening your cart…</p>}
      <FieldError>{error}</FieldError>
      {cart && cart.lines.length > 0 && (
        <div className="space-y-2">
          <Link href="/checkout" className={buttonVariants({ className: "h-13 w-full text-lg" })} onClick={onLeave}>
            Check out
          </Link>
          <p className="text-muted-foreground">You see the exact order before anything is placed.</p>
        </div>
      )}
    </div>
  );
}
