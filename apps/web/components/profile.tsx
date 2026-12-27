"use client";

import { LogOut as LogOutIcon, type LucideIcon, MapPin, ShieldCheck, UserRound } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Assistants } from "@/components/assistants";
import { AddressFields } from "@/components/address";
import { Dialog } from "@/components/dialog";
import { Form, FormField } from "@/components/form";
import { pinOf } from "@/components/pin";
import { Member, useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { ChoiceChip } from "@/components/ui/chip";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { Ambient, Card, Page } from "@/components/ui/surface";
import { callApi, type Profile } from "@/lib/api";
import { ALLERGENS, DEMO_NOTE, DIETS, isDemo, isGuest } from "@/lib/options";

export const ProfilePage = () => (
  <Member>
    {(profile) => (
      <Page>
        <Ambient />
        <h1 className="type-h1">Your profile</h1>
        {isDemo(profile) && <p className="type-small mt-4 w-fit rounded-md bg-info-soft px-4 py-2 text-info">{DEMO_NOTE} This profile is put back an hour after its last change.</p>}
        <ProfileForm profile={profile} />
        <Assistants isGuest={isGuest(profile)} />
        <LogOut profile={profile} />
      </Page>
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
    <div className="mt-8 lg:[&_button[type=submit]]:self-start" onChange={() => setNote(undefined)}>
      <Form button="Save changes" send={save}>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <div className="space-y-6">
        <Part icon={ShieldCheck} title="What you can’t eat">
          <FormField name="diet" label="What do you eat?" options={DIETS} defaultValue={profile.diet} required />
          {/* New ones after a save: the typed words have become ticks. */}
          <AllergyFields key={profile.allergens.join()} allergens={profile.allergens} />
        </Part>
        <Part icon={UserRound} title="About you">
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
          </div>
        <Part icon={MapPin} title="Where we deliver">
          <AddressFields key={`${profile.city} ${profile.address} ${pinOf(profile)}`} profile={profile} withPin />
        </Part>
        </div>
      </Form>
      <p role="status" className="mt-4 min-h-6 font-semibold">
        {note}
      </p>
      <Dialog title={`Remove ${removal?.names}?`} open={removal !== undefined} onClose={() => answer(false)}>
        <p>Dishes with {removal?.names} can then be ordered for you, here and by your assistants.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={() => answer(true)}>Remove and save</Button>
          <Button variant="outline" onClick={() => answer(false)}>
            Keep it
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

const Part = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) => (
  <Card className="p-6">
    <section aria-label={title}>
      <h2 className="type-h3 mb-6 flex items-center gap-2">
        <Icon aria-hidden="true" className="size-6 text-link" /> {title}
      </h2>
      <FieldGroup>{children}</FieldGroup>
    </section>
  </Card>
);

const AllergyFields = ({ allergens }: { allergens: string[] }) => (
  <>
    <AllergyChips allergens={allergens} />
    <FormField name="allergens" label="Anything else? (optional)" hint="Separate them with commas, such as: cashew, prawns. We refuse a word that we can’t check." />
  </>
);

/** One chip per allergy, each a checkbox named after it. */
export const AllergyChips = ({ allergens }: { allergens: string[] }) => (
  <fieldset>
    <legend className="font-semibold">Allergies</legend>
    <div className="mt-2 flex flex-wrap gap-2">
      {Object.entries(ALLERGENS).map(([key, name]) => (
        <ChoiceChip key={key} type="checkbox" name={key} defaultChecked={allergens.includes(key)}>
          {name}
        </ChoiceChip>
      ))}
    </div>
  </fieldset>
);

function LogOut({ profile }: { profile: Profile }) {
  const { logOut } = useSession();
  const [error, setError] = useState<string>();
  return (
    <section aria-label="Log out" className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
      <p>{isGuest(profile) ? "You’re using a quick-start guest account. After you log out, nobody can open it again." : `You are logged in as ${profile.email}.`}</p>
      <Button variant="outline" onClick={() => void logOut().catch((thrown: Error) => setError(`You are still logged in. ${thrown.message}`))}>
        <LogOutIcon aria-hidden="true" /> Log out
      </Button>
      <FieldError>{error}</FieldError>
    </section>
  );
}
