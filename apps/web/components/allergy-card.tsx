"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { callApi, NOT_NOW_KEY, type Profile } from "@/lib/api";
import { DEMO_USERS } from "@/lib/options";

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
  const isDemo = DEMO_USERS.some(({ email }) => email === profile.email); // shared, so one visitor's allergy would be everyone's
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
      <p role="status" className="text-sm text-muted-foreground">
        Saved in your profile: no {names}.
      </p>
    );
  }
  if (dismissed) return null;
  return (
    <section aria-label="Save an allergy" className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <p>
        Leave out {names} in every order?{" "}
        {isDemo ? "Genie does so in this chat. Demo account: saving is turned off." : "Your profile keeps it as an allergy."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" className="h-11" disabled={saving || isDemo} focusableWhenDisabled={!isDemo} onClick={() => void save()}>
          Save to profile
        </Button>
        <Button
          variant="ghost"
          className="h-11"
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
