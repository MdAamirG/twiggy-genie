import type { ReactNode } from "react";
import { CartLines } from "@/components/cart-panel";
import type { Preview } from "@/lib/cart";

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
