import { type Cart, rupees } from "@/lib/cart";

/** What is in the cart. Takes only data, so that the shop can use it too (D71). */
export function CartPanel({ cart }: { cart: Cart }) {
  if (cart.lines.length === 0) return <p className="text-muted-foreground">Your cart is empty. The dishes you add show here with their prices.</p>;
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">From {cart.restaurant?.name}</p>
      <CartLines cart={cart} />
      {cart.exclusions && cart.exclusions.length > 0 && <p className="text-muted-foreground">Also avoiding: {cart.exclusions.join(", ")}</p>}
    </div>
  );
}

/** The dishes with their prices, and the total. */
export function CartLines({ cart }: { cart: Pick<Cart, "lines" | "total"> }) {
  return (
    <>
      <ul className="divide-y divide-current/15">
        {cart.lines.map((line) => (
          <li key={line.dish_id} className="py-2">
            <div className="flex justify-between gap-3 leading-snug font-medium">
              <span className="min-w-0 break-words">
                {line.quantity} × {line.name}
              </span>
              <span className="shrink-0 tabular-nums">{rupees(line.line_total)}</span>
            </div>
            {line.quantity > 1 && <p className="text-sm text-muted-foreground">{rupees(line.price)} each</p>}
            {line.blocked_reason && <p className="text-sm text-destructive">Can&apos;t be ordered: {line.blocked_reason}</p>}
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
