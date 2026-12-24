"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useSession } from "@/components/session";
import { callApi } from "@/lib/api";
import { type Cart, countOf, rupees } from "@/lib/cart";

type CartState = {
  /** Undefined until it is known. */
  cart: Cart | undefined;
  setCart: (cart: Cart) => void;
  refresh: () => Promise<void>;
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

  return <CartContext value={{ cart, setCart, refresh }}>{children}</CartContext>;
}

/** What is in the cart, at the bottom of the shop's pages. */
export function CartBar() {
  const { cart } = useCart();
  return (
    <div role="status" className="sticky bottom-0 z-10">
      {cart && cart.lines.length > 0 && (
        <p className="mx-auto mb-4 flex w-[calc(100%-2rem)] max-w-2xl items-center justify-between gap-4 rounded-xl bg-primary px-4 py-3 text-lg text-primary-foreground">
          <span className="min-w-0 truncate">
            {countOf(cart)} from {cart.restaurant?.name}
          </span>
          <strong className="font-display text-2xl leading-none tabular-nums">{rupees(cart.total)}</strong>
        </p>
      )}
    </div>
  );
}
