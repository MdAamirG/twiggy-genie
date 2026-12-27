"use client";

import { useRouter } from "next/navigation";
import { Form } from "@/components/form";
import { AllergyChips } from "@/components/profile";
import { useSession, wantedPage } from "@/components/session";
import { ChoiceChip } from "@/components/ui/chip";
import { callApi, forgetChat, logIn } from "@/lib/api";
import { rupees } from "@/lib/cart";
import { ALLERGENS, CITIES, DIETS } from "@/lib/options";

const BUDGETS = [300, 500, 1000];

/**
 * A new account from a few taps (D125). It is an ordinary one under a made-up name: nobody keeps the password, and the API deletes it after
 * seven idle days, like the test users of `/api/eval/token`.
 */
export function QuickStart() {
  const router = useRouter();
  const { profile, setProfile } = useSession();

  async function start(values: Record<string, string>) {
    const picked = new FormData(document.querySelector<HTMLFormElement>("#quick-start form")!); // which of the radio buttons is on
    const city = picked.get("city") as string;
    const login = { email: `guest-${crypto.randomUUID()}@twiggy.test`, password: crypto.randomUUID() };
    const budget = Number(picked.get("budget"));
    await callApi("POST", "/api/auth/signup", {
      ...login,
      ...{ name: "Guest", city, address: `Flat 4, Test Street, ${city}`, diet: picked.get("diet") },
      allergens: Object.keys(ALLERGENS).filter((key) => values[key]),
      ...(budget > 0 && { budget }),
    });
    const next = await logIn(login);
    forgetChat(); // it was someone else's
    setProfile(next);
    router.replace(wantedPage());
  }

  return (
    <div id="quick-start">
      <Form button="Start ordering" send={start}>
        <Choice name="diet" title="What do you eat?" options={Object.entries(DIETS)} chosen="veg" />
        <AllergyChips allergens={["peanut"]} />
        <Choice name="city" title="City" options={CITIES.map((city) => [city, city])} chosen={CITIES[0]!} />
        <Choice name="budget" title="Budget for one order" options={[...BUDGETS.map((budget): [string, string] => [String(budget), rupees(budget)]), ["", "No limit"]]} chosen="500" />
      </Form>
      <p className="type-small mt-4 text-muted-foreground">
        No email and no password. The account deletes itself after 7 days without use, and nothing is charged or delivered.
        {profile && ` You are logged in as ${profile.name ?? "someone"} now, and this changes to the new account.`}
      </p>
    </div>
  );
}

const Choice = ({ name, title, options, chosen }: { name: string; title: string; options: [value: string, text: string][]; chosen: string }) => (
  <fieldset>
    <legend className="font-semibold">{title}</legend>
    <div className="mt-2 flex flex-wrap gap-2">
      {options.map(([value, text]) => (
        <ChoiceChip key={value} type="radio" name={name} value={value} defaultChecked={value === chosen}>
          {text}
        </ChoiceChip>
      ))}
    </div>
  </fieldset>
);
