"use client";

import { Clock, MapPin, ShieldAlert } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { CartLines } from "@/components/cart-panel";
import { useSession } from "@/components/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WhyChips } from "@/components/why-chips";
import { type Consent, type Preview, rupees } from "@/lib/cart";
import { arrivalText } from "@/lib/eta";
import { whyFits } from "@/lib/why";

/** Why the total takes a second yes, from core's own reasons: "Above your ₹500 budget", "Above ₹2,000". */
const aboveIn = ({ acknowledgement_reasons = [] }: Preview) =>
  acknowledgement_reasons.map((reason) => {
    const limit = /₹[\d,]*\d/.exec(reason)?.[0] ?? "";
    return /budget/i.test(reason) ? `Above your ${limit} budget` : `Above ${limit}`;
  });

type CardProps = { preview: Preview; /** The most this order may cost, from the profile or this chat. */ budget: number | null; children?: ReactNode };

/** An order as it would be placed, as a receipt. Takes the buttons as children, so that the chat and the shop share it (D71). */
export function PreviewCard({ preview, budget, children }: CardProps) {
  const { profile, simSpeed } = useSession();
  const why = profile ? whyFits({ profile, avoiding: preview.exclusions, under: preview.needs_acknowledgement ? null : budget }) : [];
  return (
    <section aria-label="Order preview" className="receipt max-w-lg animate-rise bg-card">
      <div className="space-y-4 p-6 pb-10">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="type-h3">{preview.restaurant?.name}</h2>
          <Badge tone="info">Not ordered yet</Badge>
        </div>
        <CartLines cart={preview} />
        <dl className="space-y-2 border-t border-dashed border-input/60 pt-4">
          <div className="flex items-start gap-3">
            <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Delivery time</dt>
            <dd>
              <strong className="font-semibold tabular-nums">{arrivalText(preview.eta_min, simSpeed)}</strong>
            </dd>
          </div>
          <div className="flex items-start gap-3">
            <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <dt className="sr-only">Delivery address</dt>
            <dd>{preview.address}</dd>
          </div>
        </dl>
        <WhyChips why={why} warnings={aboveIn(preview)} label="Checked for you" />
        {children}
      </div>
    </section>
  );
}

/** The second question about a high total: why it is asked, and the exact amount. It looks like a warning, so that it isn't taken for the first. */
export const SecondYes = ({ total, reasons = [], children }: { total: number; /** Core's own, of which the budget comes last. */ reasons?: string[]; children: ReactNode }) => (
  <div className="max-w-lg animate-rise space-y-4 rounded-lg border-2 border-warn bg-warn-soft p-6">
    <div className="flex items-start gap-3">
      <ShieldAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-warn" />
      <div>
        <p className="type-h4">{reasons.at(-1)?.replace("the user's", "your") ?? "This is a large order."}</p>
        <p className="text-muted-foreground">So I’m asking once more. Is this amount right?</p>
      </div>
    </div>
    <p className="type-figure text-[2.441rem] leading-none">{rupees(total)}</p>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

export const SIMULATED = "No payment is taken, and the delivery is simulated: no food comes to your door.";

type PlaceOrderProps = { preview: Preview; busy: boolean; onPlace: (consent: Consent) => void };

/** The button that places a previewed order. Pressing it is the consent (D83), and a high total takes a second press. Give it the confirmation as its key. */
export function PlaceOrder({ preview, busy, onPlace }: PlaceOrderProps) {
  const { confirmation_id, total, needs_acknowledgement, acknowledgement_reasons } = preview;
  const [agreeing, setAgreeing] = useState(false);
  const agree = useRef<HTMLDivElement>(null);
  return (
    <>
      {agreeing ? (
        <div ref={agree} tabIndex={-1}>
          <SecondYes total={total} reasons={acknowledgement_reasons}>
            <Button variant="warn" size="lg" loading={busy} onClick={() => onPlace({ confirmation_id, acknowledge_total: total })}>
              Place it for {rupees(total)}
            </Button>
            <Button variant="ghost" size="lg" disabled={busy} onClick={() => setAgreeing(false)}>
              Go back
            </Button>
          </SecondYes>
        </div>
      ) : (
        <Button
          size="xl"
          className="w-full"
          loading={busy}
          onClick={() => {
            if (!needs_acknowledgement) return onPlace({ confirmation_id });
            setAgreeing(true);
            requestAnimationFrame(() => agree.current?.focus());
          }}
        >
          Place order · {rupees(total)}
        </Button>
      )}
      <p className="type-small text-muted-foreground">{SIMULATED}</p>
    </>
  );
}
