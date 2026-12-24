"use client";

import { X } from "lucide-react";
import { type ChangeEvent, createContext, type ReactNode, useContext, useRef, useState } from "react";
import { Form, FormField } from "@/components/form";
import { useSession } from "@/components/session";
import { Button } from "@/components/ui/button";
import { callApi, type Profile } from "@/lib/api";
import { CITIES, DEMO_NOTE, isDemo } from "@/lib/options";

const AddressContext = createContext(() => {});
/** Opens the form for the city and address. */
export const useAddressForm = () => useContext(AddressContext);

/** One form for city and address on every page, because an address is only right in its city (D73). */
export function AddressProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <AddressContext
      value={() => {
        setOpen(true);
        dialog.current?.showModal();
      }}
    >
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="address-title"
        onClose={() => setOpen(false)}
        className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-xl bg-card p-5 text-foreground backdrop:bg-foreground/50 sm:p-7"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id="address-title" className="text-3xl leading-tight font-extrabold">
            Where should we deliver?
          </h2>
          <Button variant="ghost" className="-mt-1 -mr-2 px-3" aria-label="Close" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" className="size-5" />
          </Button>
        </div>
        {open && profile && <AddressForm profile={profile} onSaved={() => dialog.current?.close()} />}
      </dialog>
    </AddressContext>
  );
}

function AddressForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const { setProfile } = useSession();
  const [city, setCity] = useState(profile.city);
  const [address, setAddress] = useState(profile.address ?? "");
  const moving = city !== profile.city;
  return (
    <Form
      button="Save address"
      send={async (values) => {
        setProfile(await callApi<Profile>("PUT", "/api/profile", values));
        onSaved();
      }}
    >
      {isDemo(profile) && <p className="rounded-lg bg-secondary px-3 py-2">{DEMO_NOTE}</p>}
      <FormField
        name="city"
        label="City"
        options={Object.fromEntries(CITIES.map((name) => [name, name]))}
        hint="Moving to another city replaces your address."
        required
        value={city}
        onChange={({ target }: ChangeEvent<HTMLSelectElement>) => {
          setCity(target.value);
          setAddress(target.value === profile.city ? (profile.address ?? "") : "");
        }}
      />
      <FormField
        name="address"
        label={moving ? `Your address in ${city}` : "Delivery address"}
        autoComplete="street-address"
        maxLength={500}
        required
        value={address}
        onChange={({ target }) => setAddress(target.value)}
      />
    </Form>
  );
}
