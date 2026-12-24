"use client";

import { useRouter } from "next/navigation";
import { Form, FormField } from "@/components/form";
import { useSession } from "@/components/session";
import { ApiError, callApi, logIn } from "@/lib/api";
import { CITIES, DIETS } from "@/lib/options";

export function SignUpForm() {
  const router = useRouter();
  const { setProfile } = useSession();

  async function signUp({ email = "", password = "", allergens = "", ...profile }: Record<string, string>) {
    // Every word goes to the API as typed. It refuses one it doesn't know, which must never be dropped here.
    const words = allergens.split(",").map((word) => word.trim()).filter(Boolean);
    await callApi("POST", "/api/auth/signup", { ...profile, email, password, allergens: words });
    try {
      setProfile(await logIn({ email, password }));
    } catch (error) {
      throw new ApiError(`Your account is ready, but logging in failed. ${(error as Error).message} Use the Log in link below.`);
    }
    router.replace("/");
  }

  return (
    <Form button="Sign up" send={signUp}>
      <FormField name="name" label="Name" autoComplete="name" required />
      <FormField name="email" label="Email" type="email" autoComplete="email" required />
      <FormField name="password" label="Password" type="password" autoComplete="new-password" hint="At least 8 characters" required />
      <FormField name="city" label="City" options={Object.fromEntries(CITIES.map((city) => [city, city]))} required />
      <FormField name="address" label="Delivery address" autoComplete="street-address" required />
      <FormField name="diet" label="What do you eat?" options={DIETS} required />
      <FormField
        name="allergens"
        label="Allergies (optional)"
        hint="Separate them with commas, such as: peanut, milk. Dishes with these are never ordered for you."
      />
    </Form>
  );
}
