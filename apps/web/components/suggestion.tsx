"use client";

import { useEffect, useState } from "react";
import { useCart } from "@/components/cart";
import { Button } from "@/components/ui/button";
import { callApi, type Profile } from "@/lib/api";

type Suggestion = { title: string; dishes: string[]; query: string; message: string };

/** Something safe that suits the hour and the weather. Core decides (D120). */
export function useSuggestion({ city, diet, allergens }: Profile) {
  const { cart } = useCart();
  const [suggestion, setSuggestion] = useState<Suggestion>();
  useEffect(() => {
    let current = true;
    void callApi<{ suggestion?: Suggestion }>("GET", "/api/suggestion")
      .catch(() => ({ suggestion: undefined })) // the page is complete without it
      .then((next) => current && setSuggestion(next.suggestion));
    return () => {
      current = false;
    };
  }, [city, diet, allergens.join(), cart?.exclusions?.join()]);
  return suggestion;
}

export function SuggestionCard({ profile, onShow }: { profile: Profile; onShow: (query: string) => void }) {
  const suggestion = useSuggestion(profile);
  if (!suggestion) return null;
  const { title, dishes, query } = suggestion;
  return (
    <section aria-labelledby="suggestion" className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3 rounded-xl bg-secondary p-4 sm:p-5">
      <div className="min-w-0">
        <h2 id="suggestion" className="text-2xl leading-tight font-bold">
          {title}
        </h2>
        <p className="mt-1 text-lg">{dishes.join(", ")}</p>
      </div>
      <Button onClick={() => onShow(query)}>Show me</Button>
    </section>
  );
}
