import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Cart, rupees } from "@/lib/cart";

type Line = Cart["lines"][number];
/** Missing where the cart is only shown. */
type Change = { change?: (line: Line, quantity: number) => void; busy?: boolean };

/** What is in the cart. Takes only data, so that the chat and the shop share it (D71). */
export function CartPanel({ cart, ...change }: { cart: Cart } & Change) {
  if (cart.lines.length === 0) return <p className="text-muted-foreground">Your cart is empty. The dishes you add show here with their prices.</p>;
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">
        From {cart.restaurant?.name}
        {cart.eta_min !== undefined && `, about ${cart.eta_min} minutes`}
      </p>
      <CartLines cart={cart} {...change} />
      {cart.exclusions && cart.exclusions.length > 0 && (
        <p className="text-muted-foreground">
          Also avoiding {cart.exclusions.join(", ").replaceAll("_", " ")}, as said in a chat. This lasts until the cart is empty.
        </p>
      )}
    </div>
  );
}

/** The dishes with their prices, and the total. */
export function CartLines({ cart, change, busy }: { cart: Pick<Cart, "lines" | "total"> } & Change) {
  return (
    <>
      <ul className="divide-y divide-current/15">
        {cart.lines.map((line) => (
          <li key={line.dish_id} className="py-2">
            <div className="flex justify-between gap-3 leading-snug font-medium">
              <span className="min-w-0 break-words">{change ? line.name : `${line.quantity} × ${line.name}`}</span>
              <span className="shrink-0 tabular-nums">{rupees(line.line_total)}</span>
            </div>
            {line.quantity > 1 && <p className="text-sm text-muted-foreground">{rupees(line.price)} each</p>}
            {line.blocked_reason && <p className="text-sm text-destructive">Can&apos;t be ordered: {line.blocked_reason}</p>}
            {change && <Quantity line={line} change={change} busy={busy} />}
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between border-t-2 border-current pt-2 font-display text-2xl font-bold">
        <span>Total</span>
        <span className="tabular-nums">{rupees(cart.total)}</span>
      </p>
    </>
  );
}

/** A dish that can no longer be ordered can only be removed. */
function Quantity({ line, change, busy }: { line: Line; change: NonNullable<Change["change"]>; busy: boolean | undefined }) {
  const { name, quantity, blocked_reason } = line;
  const shared = { variant: "secondary", disabled: busy, focusableWhenDisabled: true } as const;
  return (
    <div className="mt-1.5 flex items-center gap-1">
      {!blocked_reason && (
        <>
          <Button {...shared} className="w-11 px-0" aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`} onClick={() => change(line, quantity - 1)}>
            <Minus aria-hidden="true" />
          </Button>
          <span className="w-9 text-center font-semibold tabular-nums">
            <span className="sr-only">Quantity</span> {quantity}
          </span>
          <Button {...shared} className="w-11 px-0" aria-label={`One more ${name}`} onClick={() => change(line, quantity + 1)}>
            <Plus aria-hidden="true" />
          </Button>
        </>
      )}
      <Button {...shared} variant="ghost" className={blocked_reason ? "-ml-4" : "ml-auto -mr-4"} aria-label={`Remove all ${name}`} onClick={() => change(line, 0)}>
        <Trash2 aria-hidden="true" /> Remove
      </Button>
    </div>
  );
}
