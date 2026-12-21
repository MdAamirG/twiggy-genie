import { type Db, users } from "@twiggy/db";
import { z } from "zod";
import { ALLERGEN_WORDS, DIET_WORDS, toAllergens, toDiet } from "./dietary.ts";
import { parse, unknownValue } from "./errors.ts";
import { CITY_CENTRES, CITY_WORDS, toCity } from "./places.ts";

const profileInput = z.object({
  diet: z.string().nullish(),
  allergens: z.array(z.string()).nullish(),
  city: z.string().nullish(),
  budget: z.number().int().positive().nullish(),
});

/** Accepts common words for each field and gives missing ones a default, but never guesses at an unknown one (D26). */
function parseProfile(input: unknown) {
  const given = parse(profileInput, input);
  const diet = toDiet(given.diet ?? "nonveg");
  if (!diet) throw unknownValue("diet", given.diet, DIET_WORDS);
  const city = toCity(given.city ?? "Bengaluru");
  if (!city) throw unknownValue("city", given.city, CITY_WORDS);
  const allergens = (given.allergens ?? []).flatMap((word) => {
    const keys = toAllergens(word);
    if (keys.length === 0) throw unknownValue("allergen", word, ALLERGEN_WORDS);
    return keys;
  });
  return { diet, city, allergens: [...new Set(allergens)].sort(), default_budget: given.budget };
}

/** Creates a throwaway user for automated tests (D28) and returns its id. */
export async function createEvalUser(db: Db, now: Date, input: unknown): Promise<string> {
  const profile = parseProfile(input);
  const [user] = await db
    .insert(users)
    .values({
      ...profile,
      ...CITY_CENTRES[profile.city],
      address_text: `Test address, ${profile.city}`,
      is_eval: true,
      created_at: now,
    })
    .returning({ id: users.id });
  return user!.id;
}
