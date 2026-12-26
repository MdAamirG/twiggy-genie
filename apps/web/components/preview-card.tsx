"use client";

import { type ReactNode, useRef, useState } from "react";
import { CartLines } from "@/components/cart-panel";
import { Button } from "@/components/ui/button";
import { type Consent, type Preview, rupees } from "@/lib/cart";

/** An order as it would be placed. Takes only data, and the buttons as children, so that the shop can use it too (D71). */
export function PreviewCard({ preview, children }: { preview: Preview; children?: ReactNode }) {
  return (
    <section aria-label="Order preview" className="max-w-lg space-y-4 rounded-xl bg-highlight/45 p-4 sm:p-5">
      <div>
        <h2 className="text-2xl leading-tight font-bold">{preview.restaurant?.name}</h2>
        <p>Preview, not ordered yet</p>
      </div>
      <CartLines cart={preview} />
      <p>
        About {preview.eta_min} minutes, to {preview.address}
      </p>
      {children}
    </section>
  );
}

type PlaceOrderProps = { preview: Preview; budget: number | null; busy: boolean; onPlace: (consent: Consent) => void };

/** The button that places a previewed order. Pressing it is the consent (D83), and a high total takes a second press. Give it the confirmation as its key. */
export function PlaceOrder({ preview, budget, busy, onPlace }: PlaceOrderProps) {
  const { confirmation_id, total, needs_acknowledgement, acknowledgement_reasons = [] } = preview;
  const [agreeing, setAgreeing] = useState(false);
  const agree = useRef<HTMLDivElement>(null);
  return (
    <>
      {agreeing ? (
        <div ref={agree} tabIndex={-1} className="space-y-3 border-t-2 border-current pt-4 outline-none">
          <p className="text-lg font-semibold">
            {acknowledgement_reasons.some((reason) => reason.includes("budget")) && budget !== null ? `This is above your budget of ${rupees(budget)}.` : "This is a large order."} Is{" "}
            {rupees(total)} right?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} focusableWhenDisabled onClick={() => onPlace({ confirmation_id, acknowledge_total: total })}>
              Place it for {rupees(total)}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setAgreeing(false)}>
              Go back
            </Button>
          </div>
        </div>
      ) : (
        <Button
          className="h-13 w-full text-lg"
          disabled={busy}
          focusableWhenDisabled
          onClick={() => {
            if (!needs_acknowledgement) return onPlace({ confirmation_id });
            setAgreeing(true);
            requestAnimationFrame(() => agree.current?.focus());
          }}
        >
          Place order · {rupees(total)}
        </Button>
      )}
      <p className="text-sm">No payment is taken, and the delivery is simulated: no food comes to your door.</p>
    </>
  );
}
