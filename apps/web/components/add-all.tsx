"use client";

import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { useCart } from "@/components/cart";
import { Dialog } from "@/components/dialog";
import { Button } from "@/components/ui/button";
import { addLines } from "@/lib/add-lines";
import { type ApiError, callApi } from "@/lib/api";
import { type Cart, refusalOf } from "@/lib/cart";
import { flyToCart } from "@/lib/fly";

type Line = { dish_id: string; name: string; quantity: number };
type Props = {
  lines: Line[];
  label: ReactNode;
  "aria-label"?: string;
  variant?: "default" | "outline";
  /** Allergies said in a chat, which the cart is to keep to as well. */
  avoiding?: string[];
  /** What to say about the dishes that went in, if anything. */
  done?: (added: Line[]) => string | undefined;
  /** Says that it is done in a toast, and doesn't open the cart. */
  quiet?: boolean;
};

/** Puts several dishes of one restaurant into the cart by the normal cart calls, so that every rule applies. Says what couldn't be added. */
export function AddAll({ lines, label, variant, avoiding = [], done: noteOf, quiet, ...props }: Props) {
  const { cart, setCart, refresh, openCart } = useCart();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const [note, setNote] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  /** The cart that would have to go, while the user is asked about it. */
  const [old, setOld] = useState<{ restaurant: string; dishes: string }>();

  async function add(replace: boolean) {
    if (busy) return;
    setBusy(true);
    setOld(undefined);
    setRefused([]);
    setNote(undefined);
    // A new cart starts without the old one's allergies, unless they are sent again (D104).
    const exclude_allergens = cart?.exclusions || avoiding.length > 0 ? [...new Set([...(cart?.exclusions ?? []), ...avoiding])] : undefined;
    const done = await addLines(lines, { replace, exclude_allergens }, (body) => callApi<Cart>("POST", "/api/cart/items", body));
    if (done.cart) setCart(done.cart);
    setOld(done.old);
    setRefused([...new Set(done.refused.map(({ line, error }) => refusalOf(error as ApiError, line.name)))]);
    setBusy(false);
    if (done.old) return;
    const added = noteOf?.(lines.filter((line) => !done.refused.some((one) => one.line === line)));
    if (done.refused.length > 0) setNote(added);
    else if (added) toast.success(added);
    if (done.refused.length > 0) return void refresh(); // it may have changed elsewhere, or have been too late to answer
    flyToCart(box.current?.closest("li, section")?.querySelector("img"));
    if (quiet) toast.success(`${lines[0]!.name} is in your cart`, { action: { label: "See cart", onClick: openCart } });
    else openCart();
  }

  return (
    <div ref={box} className="space-y-2">
      <Button variant={variant} loading={busy} onClick={() => void add(false)} {...props}>
        {label}
      </Button>
      <p role="status" className="type-small font-semibold empty:hidden">
        {note}
      </p>
      <div role="alert" className="empty:hidden">
        {refused.map((why) => (
          <p key={why} className="type-small font-semibold text-danger">
            {why}
          </p>
        ))}
      </div>
      <Dialog title="Start a new cart?" open={old !== undefined} onClose={() => setOld(undefined)}>
        <p>
          An order comes from one restaurant. This removes {old?.dishes} from {old?.restaurant}.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={() => void add(true)}>Start a new cart</Button>
          <Button variant="outline" onClick={() => setOld(undefined)}>
            Keep my cart
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
