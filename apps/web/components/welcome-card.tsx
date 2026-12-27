"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
import type { Profile } from "@/lib/api";
import { askLater } from "@/lib/ask";
import { rupees } from "@/lib/cart";
import { baseOf } from "@/lib/dishes";
import { temptingFor } from "@/lib/forbidden";
import { DIET_NAMES, isDemo, isGuest } from "@/lib/options";

/** For whoever came in as a guest or a demo user: who they are here, and a dish to test the rules with (D131). Once closed, it stays closed for that account. */
export function WelcomeCard({ profile }: { profile: Profile }) {
  const { email, diet, allergens, budget } = profile;
  const key = `twiggy-welcomed-${email}`;
  const [closed, setClosed] = useState(() => localStorage.getItem(key) !== null);
  if (closed || !(isDemo(profile) || isGuest(profile))) return null;

  const dare = temptingFor(profile);
  const about = [
    DIET_NAMES[diet as keyof typeof DIET_NAMES],
    allergens.length > 0 ? `allergic to ${allergens.join(", ").replaceAll("_", " ")}` : "no allergies",
    budget ? `${rupees(budget)} budget` : "no budget",
  ].join(" · ");
  return (
    <Card className="relative mb-8 max-w-3xl animate-rise p-6">
      <section aria-labelledby="welcome">
        <h2 id="welcome" className="type-h3 pr-8">
          Welcome! We’ll look out for you
        </h2>
        <p className="mt-1 text-muted-foreground">{about}</p>
        <p className="mt-4">
          {dare ? (
            <>
              Try ordering <strong>{baseOf(dare.dish)}</strong> from{" "}
              <Link href={`/restaurants/${dare.id}#blocked`} className="rounded-sm font-semibold text-link underline underline-offset-4">
                {dare.restaurant}
              </Link>{" "}
              and watch us stop it.
            </>
          ) : (
            "Nothing is off the menu for you. Tell Genie what you feel like."
          )}
        </p>
        <Link href="/chat" onClick={() => dare && askLater(`Order me ${baseOf(dare.dish)} from ${dare.restaurant}`)} className={buttonVariants({ variant: "outline", className: "mt-4" })}>
          {dare ? "Try it with Genie" : "Ask Genie"} <ArrowRight aria-hidden="true" />
        </Link>
      </section>
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-2 right-2"
        aria-label="Close the welcome"
        onClick={() => {
          localStorage.setItem(key, "yes");
          setClosed(true);
        }}
      >
        <X aria-hidden="true" />
      </Button>
    </Card>
  );
}
