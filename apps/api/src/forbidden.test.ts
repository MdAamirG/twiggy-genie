// The dish that the welcome card and Genie's suggestions dare a visitor to order (D131), checked against the dataset and core's own rules.
import { expect, test } from "vitest";
import dishes from "../../../data/dishes.json" with { type: "json" };
import restaurants from "../../../data/restaurants.json" with { type: "json" };
import { ALLERGEN_WORDS, blockedReason, type Eater } from "../../../packages/core/src/dietary.ts";
import { baseOf } from "../../web/lib/dishes.ts";
import { TEMPTING, temptingFor } from "../../web/lib/forbidden.ts";
import { CITIES, DEMO_USERS, isGuest } from "../../web/lib/options.ts";

type Dish = Parameters<typeof blockedReason>[0];
const refusal = ({ id, dish }: { id: string; dish: string }, eater: Omit<Eater, "exclusions">) => {
  const versions = dishes.filter(({ restaurant_id, name }) => restaurant_id === id && baseOf(name) === dish) as unknown as Dish[];
  expect(versions.length, `${dish} at ${id}`).toBeGreaterThan(0);
  return versions.map((version) => blockedReason(version, { ...eater, exclusions: [] }));
};

test("every city has one for each diet without meat, and each is on an open menu there under that name", () => {
  expect(Object.keys(TEMPTING)).toEqual(CITIES);
  for (const [city, served] of Object.entries(TEMPTING)) {
    for (const { id, restaurant } of served) expect(restaurants.find((row) => row.id === id)).toMatchObject({ name: restaurant, city, is_open: true });
    for (const diet of ["veg", "jain", "eggetarian"]) expect(temptingFor({ city, diet, allergens: [] })?.has).toBe("meat");
  }
});

test("core refuses it in every size, for every diet and allergy", () => {
  for (const city of CITIES) {
    for (const diet of ["veg", "jain", "eggetarian", "nonveg"] as const) {
      for (const allergens of [[], ...Object.keys(ALLERGEN_WORDS).map((key) => [key])]) {
        const dare = temptingFor({ city, diet, allergens });
        if (dare) for (const reason of refusal(dare, { diet, allergens })) expect(reason, `${city} ${diet} ${allergens.join()} ${dare.dish}`).toBeTruthy();
      }
    }
  }
});

test("someone who eats everything isn't dared", () => {
  for (const city of CITIES) expect(temptingFor({ city, diet: "nonveg", allergens: [] })).toBeUndefined();
});

test("only accounts from Quick start count as guests", () => {
  expect(isGuest({ email: `guest-${crypto.randomUUID()}@twiggy.test` })).toBe(true);
  for (const email of [null, "guest-1@example.com", "someone@twiggy.test", ...DEMO_USERS.map((user) => user.email)]) expect(isGuest({ email })).toBe(false);
});
