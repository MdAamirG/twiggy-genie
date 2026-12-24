"use client";

import { type ReactNode, useState } from "react";
import { Assistants } from "@/components/assistants";
import { AddressFields } from "@/components/address";
import { Dialog } from "@/components/dialog";
import { Form, FormField } from "@/components/form";
import { pinOf } from "@/components/pin";
import { Member, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { callApi, type Profile } from "@/lib/api";
import { ALLERGENS, DEMO_NOTE, DIETS, isDemo } from "@/lib/options";

export const ProfilePage = () => (
  <Member>
    {(profile) => (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <h1 className="text-5xl leading-[0.95] font-extrabold sm:text-7xl">Your profile</h1>
        {isDemo(profile) && (
          <p className="mt-4 w-fit rounded-lg bg-highlight/45 px-3 py-2">{DEMO_NOTE} This profile is reset at every restart, and at least once a day.</p>
        )}
        <ProfileForm profile={profile} />
        <Assistants />
        <LogOut email={profile.email} />
      </main>
    )}
  </Member>
);

const nameOf = (allergen: string) => (ALLERGENS[allergen as keyof typeof ALLERGENS] ?? allergen).toLowerCase();

/** Every rule is core's. This sends only what was changed, so that it can't undo what another tab or client has saved meanwhile. */
function ProfileForm({ profile }: { profile: Profile }) {
  const { setProfile } = useSession();
  const [note, setNote] = useState<string>();
  /** The allergies about to be removed, while the user is asked about them. */
  const [removal, setRemoval] = useState<{ names: string; answer: (yes: boolean) => void }>();

  function answer(yes: boolean) {
    removal?.answer(yes);
    setRemoval(undefined);
  }

  async function save(values: Record<string, string>) {
    setNote(undefined);
    const ticked = Object.keys(ALLERGENS).filter((key) => values[key]);
    // Every word goes to the API as typed. It refuses one it doesn't know, which must never be dropped here.
    const words = values.allergens!.split(",").map((word) => word.trim()).filter(Boolean);
    const removed = profile.allergens.filter((key) => !ticked.includes(key));
    const budget = values.budget ? Number(values.budget) : null;
    const [lat, lng] = values.pin ? values.pin.split(",").map(Number) : [null, null]; // nothing clears it
    const moved = values.city !== profile.city;
    const changes = {
      ...(values.name !== (profile.name ?? "") && { name: values.name }),
      ...(values.diet !== profile.diet && { diet: values.diet }),
      ...(budget !== profile.budget && { budget }),
      ...(moved && { city: values.city }),
      ...((moved || values.address !== profile.address) && { address: values.address }),
      ...(values.pin !== (moved ? "" : pinOf(profile)) && { lat, lng }),
    };
    const added = [...ticked.filter((key) => !profile.allergens.includes(key)), ...words];
    const newAllergies = added.length > 0 || removed.length > 0;
    if (Object.keys(changes).length === 0 && !newAllergies) return setNote("Nothing to save: you haven’t changed anything.");
    if (removed.length > 0 && !(await new Promise<boolean>((resolve) => setRemoval({ names: removed.map(nameOf).join(" and "), answer: resolve })))) {
      return setNote("Nothing was saved.");
    }
    // The API takes the whole list, and another window may have saved an allergy since this one looked.
    const now = newAllergies ? (await callApi<Profile>("GET", "/api/profile")).allergens : [];
    const allergens = [...now.filter((key) => !removed.includes(key)), ...added];
    setProfile(await callApi<Profile>("PUT", "/api/profile", { ...changes, ...(newAllergies && { allergens }) }));
    setNote("Saved.");
  }

  return (
    <div className="mt-8 max-w-xl" onChange={() => setNote(undefined)}>
      <Form button="Save changes" send={save}>
        <Part title="What you can’t eat">
          <FormField name="diet" label="What do you eat?" options={DIETS} defaultValue={profile.diet} required />
          {/* New ones after a save: the typed words have become ticks. */}
          <AllergyFields key={profile.allergens.join()} allergens={profile.allergens} />
        </Part>
        <Part title="Where we deliver">
          <AddressFields key={`${profile.city} ${profile.address} ${pinOf(profile)}`} profile={profile} withPin />
        </Part>
        <Part title="About you">
          <FormField name="name" label="Name" autoComplete="name" maxLength={100} defaultValue={profile.name ?? ""} required />
          <FormField
            name="budget"
            label="Budget for one order, in ₹ (optional)"
            type="number"
            inputMode="numeric"
            min={1}
            hint="We ask again before an order costs more. Empty means no budget."
            defaultValue={profile.budget ?? ""}
          />
        </Part>
      </Form>
      <p role="status" className="mt-4 min-h-7 font-semibold">
        {note}
      </p>
      <Dialog title={`Remove ${removal?.names}?`} open={removal !== undefined} onClose={() => answer(false)}>
        <p className="text-lg">Dishes with {removal?.names} can then be ordered for you, here and by your assistants.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => answer(true)}>Remove and save</Button>
          <Button variant="outline" onClick={() => answer(false)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-4">
    <h2 className="mb-5 border-b-4 border-primary pb-1 text-2xl font-bold">{title}</h2>
    <FieldGroup>{children}</FieldGroup>
  </section>
);

const AllergyFields = ({ allergens }: { allergens: string[] }) => (
  <>
    <fieldset>
      <legend className="font-medium">Allergies</legend>
      <div className="mt-1 grid grid-cols-2 gap-x-4">
        {Object.entries(ALLERGENS).map(([key, name]) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg has-focus-visible:ring-3 has-focus-visible:ring-ring">
            <input type="checkbox" name={key} defaultChecked={allergens.includes(key)} className="size-5 shrink-0 accent-primary outline-none" />
            {name}
          </label>
        ))}
      </div>
    </fieldset>
    <FormField name="allergens" label="Anything else? (optional)" hint="Separate them with commas, such as: cashew, prawns. We refuse a word that we can’t check." />
  </>
);

function LogOut({ email }: { email: string | null }) {
  const { logOut } = useSession();
  const [error, setError] = useState<string>();
  return (
    <section aria-label="Log out" className="mt-12 space-y-3 border-t pt-6">
      <p>You are logged in as {email}.</p>
      <Button variant="outline" onClick={() => void logOut().catch((thrown: Error) => setError(`You are still logged in. ${thrown.message}`))}>
        Log out
      </Button>
      <FieldError>{error}</FieldError>
    </section>
  );
}
