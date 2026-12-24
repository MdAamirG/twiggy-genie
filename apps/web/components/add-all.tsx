"use client";

import { type ReactNode, useState } from "react";
import { useCart } from "@/components/cart";
import { Dialog } from "@/components/dialog";
import { Button } from "@/components/ui/button";
import { type ApiError, callApi } from "@/lib/api";
import { type Cart, refusalOf } from "@/lib/cart";

type Line = { dish_id: string; name: string; quantity: number };

/** Puts several dishes of one restaurant into the cart by the normal cart calls, so that every rule applies. Says what couldn't be added. */
export function AddAll({ lines, label, variant }: { lines: Line[]; label: ReactNode; variant?: "default" | "outline" }) {
  const { cart, setCart, refresh, openCart } = useCart();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  /** The cart that would have to go, while the user is asked about it. */
  const [old, setOld] = useState<{ restaurant: string; dishes: string }>();

  async function add(replace: boolean) {
    if (busy) return;
    setBusy(true);
    setOld(undefined);
    setRefused([]);
    const problems: string[] = [];
    let added = 0;
    for (const { dish_id, name, quantity } of lines) {
      try {
        // Only the first dish may replace the old cart. A new cart starts without the old one's allergies, unless they are sent again (D104).
        setCart(await callApi<Cart>("POST", "/api/cart/items", { dish_id, quantity, replace_cart: replace && added === 0, exclude_allergens: cart?.exclusions }));
        added++;
      } catch (thrown) {
        const { code, details } = thrown as ApiError;
        if (code === "DIFFERENT_RESTAURANT" && added === 0) {
          setOld(details.cart);
          setBusy(false);
          return;
        }
        problems.push(refusalOf(thrown as ApiError, name));
      }
    }
    setRefused([...new Set(problems)]);
    setBusy(false);
    if (problems.length > 0) void refresh(); // it may have changed elsewhere, or have been too late to answer
    else openCart();
  }

  return (
    <div className="space-y-2">
      <Button variant={variant} disabled={busy} focusableWhenDisabled onClick={() => void add(false)}>
        {label}
      </Button>
      <div role="alert">
        {refused.map((why) => (
          <p key={why} className="font-semibold text-destructive">
            {why}
          </p>
        ))}
      </div>
      <Dialog title="Start a new cart?" open={old !== undefined} onClose={() => setOld(undefined)}>
        <p className="text-lg">
          An order comes from one restaurant. This removes {old?.dishes} from {old?.restaurant}.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => void add(true)}>Start a new cart</Button>
          <Button variant="outline" onClick={() => setOld(undefined)}>
            Keep my cart
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
