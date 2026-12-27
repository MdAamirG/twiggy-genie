"use client";

import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useCart } from "@/components/cart";
import { DishPhoto } from "@/components/dish-photo";
import { Button } from "@/components/ui/button";
import { callApi, type Profile } from "@/lib/api";
import { photoOf } from "@/lib/dishes";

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
    <PromptCard id="suggestion" title={title} text={dishes.join(", ")} photos={dishes} tone="highlight">
      <Button onClick={() => onShow(query)}>
        Show me <ArrowRight aria-hidden="true" />
      </Button>
    </PromptCard>
  );
}

type PromptProps = { id: string; title: ReactNode; text: string; photos: string[]; tone: "highlight" | "card"; children: ReactNode };

/** An idea with the food beside it: what suits the hour, or what the user always has. */
export const PromptCard = ({ id, title, text, photos, tone, children }: PromptProps) => (
  <section aria-labelledby={id} className={cn("relative flex min-h-48 animate-rise items-center gap-4 overflow-hidden rounded-xl p-6 shadow-2", tone === "highlight" ? "bg-highlight text-highlight-foreground" : "border bg-card")}>
    <div className="min-w-0 flex-1 space-y-4">
      <div className="space-y-1">
        <h2 id={id} className="type-h2">
          {title}
        </h2>
        <p>{text}</p>
      </div>
      {children}
    </div>
    <div className="flex shrink-0 -space-x-12 max-sm:-mr-12">
      {photos
        .filter((name) => photoOf(name))
        .slice(0, 2)
        .map((name, index) => (
          <DishPhoto key={name} name={name} sizes="144px" className={cn("size-24 rounded-full border-4 border-card shadow-2 sm:size-36", index === 1 && "max-sm:hidden")} />
        ))}
    </div>
  </section>
);
