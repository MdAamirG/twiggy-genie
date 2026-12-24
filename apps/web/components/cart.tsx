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
  /** How often the cart was set, so that an older answer can't replace a newer one. */
  const version = useRef(0);
  const setCart = useCallback((next: Cart) => {
    version.current++;
    setState(next);
  }, []);

  /** If this fails, the cart shown stays the last one known. */
  const refresh = useCallback(async () => {
    const before = version.current;
    const next = await callApi<Cart>("GET", "/api/cart").catch(() => undefined);
    if (next && version.current === before) setCart(next);
  }, [setCart]);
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
