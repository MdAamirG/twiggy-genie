"use client";

import { type ChangeEvent, createContext, type ReactNode, useContext, useState } from "react";
import { Dialog } from "@/components/dialog";
import { Form, FormField } from "@/components/form";
import { PinField, pinOf } from "@/components/pin";
import { useSession } from "@/components/session";
import { callApi, type Profile } from "@/lib/api";
import { CITIES, DEMO_NOTE, isDemo } from "@/lib/options";

const AddressContext = createContext(() => {});
/** Opens the form for the city and address. */
export const useAddressForm = () => useContext(AddressContext);

/** One form for city and address on every page, because an address is only right in its city (D73). */
export function AddressProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <AddressContext value={() => setOpen(true)}>
      {children}
      <Dialog title="Where should we deliver?" open={open} onClose={() => setOpen(false)}>
        {profile && <AddressForm profile={profile} onSaved={() => setOpen(false)} />}
      </Dialog>
    </AddressContext>
  );
}

function AddressForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const { setProfile } = useSession();
  return (
    <Form
      button="Save address"
      send={async (values) => {
        setProfile(await callApi<Profile>("PUT", "/api/profile", values));
        onSaved();
      }}
    >
      {isDemo(profile) && <p className="rounded-lg bg-secondary px-3 py-2">{DEMO_NOTE}</p>}
      <AddressFields profile={profile} />
    </Form>
  );
}

/** Another city empties the address, which has to be given again. */
export function AddressFields({ profile, withPin }: { profile: Profile; withPin?: boolean }) {
  const [city, setCity] = useState(profile.city);
  const [address, setAddress] = useState(profile.address ?? "");
  const moving = city !== profile.city;
  return (
    <>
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
      {withPin && <PinField key={city} city={city} saved={moving ? "" : pinOf(profile)} />}
    </>
  );
}
