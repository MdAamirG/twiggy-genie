"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AddAll } from "@/components/add-all";
import { useCart } from "@/components/cart";
import { PromptCard } from "@/components/suggestion";
import { callApi, type Profile } from "@/lib/api";
import { type Cart, rupees } from "@/lib/cart";

type Usual = Pick<Cart, "lines" | "total"> & { restaurant: { id: string; name: string } };

/** What the user orders again and again, as far as they can order it today. Core decides (D81). */
export function useUsual({ city, diet, allergens }: Profile) {
  const { cart } = useCart();
  const [usual, setUsual] = useState<Usual>();
  useEffect(() => {
    let current = true;
    void callApi<{ usual?: Usual }>("GET", "/api/usual")
      .catch(() => ({ usual: undefined })) // the page is complete without it
      .then((next) => current && setUsual(next.usual));
    return () => {
      current = false;
    };
  }, [city, diet, allergens.join(), cart?.exclusions?.join()]);
  return usual;
}

export function UsualCard({ profile }: { profile: Profile }) {
  const usual = useUsual(profile);
  if (!usual) return null;
  return (
    <PromptCard
      id="usual"
      tone="card"
      title={
        <>
          Your usual from{" "}
          <Link href={`/restaurants/${usual.restaurant.id}`} className="rounded-sm text-link underline decoration-2 underline-offset-4">
            {usual.restaurant.name}
          </Link>
        </>
      }
      text={usual.lines.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")}
      photos={usual.lines.map(({ name }) => name)}
    >
      <AddAll lines={usual.lines} label={`Add to cart · ${rupees(usual.total)}`} />
    </PromptCard>
  );
}
