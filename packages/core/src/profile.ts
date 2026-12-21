import { type Db, users } from "@twiggy/db";
import { z } from "zod";
import { ALLERGEN_WORDS, DIET_WORDS, toAllergens, toDiet } from "./dietary.ts";
import { AppError, parse } from "./errors.ts";
import { keysFor } from "./words.ts";

/** Where a user is taken to be until they set a pin. */
const CITY_CENTRES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const CITY_WORDS: Record<keyof typeof CITY_CENTRES, string[]> = {
  Bengaluru: ["bengaluru", "bangalore", "blr"],
  Mumbai: ["mumbai", "bombay"],
  Delhi: ["delhi", "new delhi"],
  Hyderabad: ["hyderabad", "hyd"],
  Chennai: ["chennai", "madras"],
  Pune: ["pune", "poona"],
};

const profileInput = z.object({
  diet: z.string().nullish(),
  allergens: z.array(z.string()).nullish(),
  city: z.string().nullish(),
  budget: z.number().int().positive().nullish(),
});

/** Accepts common words for each field and gives missing ones a default, but never guesses at an unknown one (D26). */
function parseProfile(input: unknown) {
  const { diet, allergens, city, budget } = parse(profileInput, input);
  return {
    diet: toDiet(diet ?? "nonveg") ?? unknownValue("diet", diet, DIET_WORDS),
    allergens: [
      ...new Set(
        (allergens ?? []).flatMap((word) => {
          const keys = toAllergens(word);
          return keys.length > 0 ? keys : unknownValue("allergen", word, ALLERGEN_WORDS);
        }),
      ),
    ].sort(),
    city: keysFor(CITY_WORDS, city ?? "Bengaluru")[0] ?? unknownValue("city", city, CITY_WORDS),
    default_budget: budget,
  };
}

function unknownValue(field: string, value: unknown, words: object): never {
  const accepted = Object.keys(words);
  throw new AppError(
    "VALIDATION_ERROR",
    `Unknown ${field} ${JSON.stringify(value)}. Use one of: ${accepted.join(", ")}. Common words for these work too.`,
    { accepted },
  );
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
