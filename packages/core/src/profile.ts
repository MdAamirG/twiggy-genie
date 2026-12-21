import { type Db, users } from "@twiggy/db";
import { z } from "zod";
import { parse } from "./errors.ts";

/** Where a user is taken to be until they set a pin. */
const CITY_CENTRES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};
type City = keyof typeof CITY_CENTRES;

const profileInput = z.object({
  diet: z.enum(users.diet.enumValues),
  allergens: z.array(z.enum(["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"])),
  city: z.enum(Object.keys(CITY_CENTRES) as [City, ...City[]]),
  budget: z.number().int().positive().nullish(),
});

/** Creates a throwaway user for automated tests (D28) and returns its id. */
export async function createEvalUser(db: Db, now: Date, input: unknown): Promise<string> {
  const { diet, allergens, city, budget } = parse(profileInput, input);
  const [user] = await db
    .insert(users)
    .values({
      diet,
      allergens,
      default_budget: budget,
      city,
      ...CITY_CENTRES[city],
      address_text: `Test address, ${city}`,
      is_eval: true,
      created_at: now,
    })
    .returning({ id: users.id });
  return user!.id;
}
