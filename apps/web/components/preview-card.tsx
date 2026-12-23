import type { ReactNode } from "react";
import { CartLines } from "@/components/cart-panel";
import type { Preview } from "@/lib/cart";

/** An order as it would be placed. Takes only data, and the buttons as children, so that the shop can use it too (D71). */
export function PreviewCard({ preview, children }: { preview: Preview; children?: ReactNode }) {
  return (
    <section aria-label="Order preview" className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <div>
        <h2 className="font-medium">{preview.restaurant?.name}</h2>
        <p className="text-muted-foreground">Preview, not ordered yet</p>
      </div>
      <CartLines cart={preview} />
      <p>
        About {preview.eta_min} minutes, to {preview.address}
      </p>
      {children}
    </section>
  );
}
