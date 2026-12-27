"use client";

import { ShieldCheck, ShieldPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { callApi, NOT_NOW_KEY, type Profile } from "@/lib/api";
import { isDemo } from "@/lib/options";

type Props = { allergens: string[]; profile: Profile; onSaved: (profile: Profile) => void };

const notNow = () => (localStorage.getItem(NOT_NOW_KEY) ?? "").split(",");

/**
 * Offers to save an allergy said in the chat (D54). It doesn't say "your allergy", because "without egg" counts as one too.
 * Only its buttons answer it, never a typed "yes", which could be meant for an order. The browser saves it with the login
 * session, so Genie itself can't change a profile.
 */
export function AllergyCard({ allergens, profile, onSaved }: Props) {
  const [dismissed, setDismissed] = useState(() => allergens.every((key) => notNow().includes(key)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const names = allergens.map((key) => key.replaceAll("_", " ")).join(" or ");

  async function save() {
    setSaving(true);
    try {
      const { allergens: now } = await callApi<Profile>("GET", "/api/profile"); // may have changed in another tab
      onSaved(await callApi<Profile>("PUT", "/api/profile", { allergens: [...new Set([...now, ...allergens])] }));
      setError(undefined);
    } catch (thrown) {
      setError(`Not saved. ${(thrown as Error).message}`);
    }
    setSaving(false);
  }

  if (allergens.every((key) => profile.allergens.includes(key))) {
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-success" />
        Saved in your profile{isDemo(profile) && " for up to an hour"}: no {names}.
      </p>
    );
  }
  if (dismissed) return null;
  return (
    <section aria-label="Save an allergy" className="max-w-lg animate-rise space-y-4 rounded-lg border bg-card p-4 shadow-1">
      <div className="flex gap-3">
        <ShieldPlus aria-hidden="true" className="size-6 shrink-0 text-success" />
        <p>
          <span className="type-h4 block">Leave out {names} in every order?</span>
          <span className="text-muted-foreground">{isDemo(profile) ? "This shared demo account keeps it for up to an hour." : "Your profile keeps it as an allergy."}</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button loading={saving} onClick={() => void save()}>
          Save to profile
        </Button>
        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => {
            localStorage.setItem(NOT_NOW_KEY, [...notNow(), ...allergens].join());
            setDismissed(true);
          }}
        >
          Not now
        </Button>
      </div>
      <FieldError>{error}</FieldError>
    </section>
  );
}
