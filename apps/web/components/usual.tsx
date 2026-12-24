"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AddAll } from "@/components/add-all";
import { useCart } from "@/components/cart";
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
    <section aria-labelledby="usual" className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3 rounded-xl bg-highlight/45 p-4 sm:p-5">
      <div className="min-w-0">
        <h2 id="usual" className="text-2xl leading-tight font-bold">
          Your usual from{" "}
          <Link href={`/restaurants/${usual.restaurant.id}`} className="rounded-lg text-primary underline decoration-2 underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">
            {usual.restaurant.name}
          </Link>
        </h2>
        <p className="mt-1 text-lg">
          {usual.lines.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")}
        </p>
      </div>
      <AddAll lines={usual.lines} label={`Add to cart · ${rupees(usual.total)}`} />
    </section>
  );
}
