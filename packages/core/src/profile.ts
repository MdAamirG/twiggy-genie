import { type Db, eq, users } from "@twiggy/db";
import { z } from "zod";
import { isDemo } from "./demo.ts";
import { DIET_WORDS, toDiet, toExclusions } from "./dietary.ts";
import { distanceKm } from "./eta.ts";
import { AppError, parse, typedText, unknownValue } from "./errors.ts";
import { CITY_CENTRES, CITY_WORDS, type City, toCity } from "./places.ts";
import type { User } from "./tokens.ts";

const budget = z.int32().positive(); // as large as the column can hold

/** Farther than this from the centre, a pin isn't in the city. Most likely lat and lng were swapped. */
const CITY_RADIUS_KM = 50;

/**
 * What a user may set about themselves. Strict, because a misspelled "allergens" must be an error: ignoring it would
 * leave them believing they are protected.
 */
export const profileInput = z.strictObject({
  name: typedText(100).optional(),
  city: z.string().optional(),
  address: typedText(500).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  budget: budget.nullable().optional(),
});

export const profileOutput = z.object({
  name: z.string().nullable(),
  email: z.string().nullable(),
  city: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  diet: z.string(),
  allergens: z.array(z.string()),
  budget: z.number().nullable(),
});

/** A profile as any output may show it. The schema drops every other column, such as the password hash. */
export const profileOf = (user: User) =>
  profileOutput.parse({ ...user, address: user.address_text, budget: user.default_budget });

/**
 * The columns for what was given, reading common words but never guessing at an unknown one (D26). Fields left out stay
 * undefined. `current` is where the user is now, if they have a profile.
 */
export function profileColumns(given: z.output<typeof profileInput>, current?: Pick<User, "city" | "address_text">) {
  const diet = given.diet === undefined ? undefined : toDiet(given.diet);
  if (given.diet !== undefined && !diet) throw unknownValue("diet", given.diet, DIET_WORDS);
  const city = given.city === undefined ? undefined : toCity(given.city);
  if (given.city !== undefined && !city) throw unknownValue("city", given.city, CITY_WORDS);
  const moved = city !== undefined && city !== current?.city;
  // The old pin is at the old address, so times and the map would stay there (D73).
  const readdressed = given.address !== undefined && given.address !== current?.address_text;
  return {
    name: given.name,
    diet,
    city,
    ...pinFor(given, city ?? (current?.city as City), moved || readdressed),
    // The old address is in the old city, so preview_order must ask for a new one.
    address_text: given.address === undefined && moved && current ? null : given.address,
    allergens: given.allergens && toExclusions(given.allergens),
    default_budget: given.budget,
  };
}

/** The user's pin, or the centre of their city. Moving, to a city or an address, drops the old pin. */
function pinFor(
  { lat, lng }: { lat?: number | null; lng?: number | null },
  city: City,
  moved: boolean,
): { lat?: number; lng?: number } {
  const centre = CITY_CENTRES[city];
  if (typeof lat === "number" && typeof lng === "number") {
    if (distanceKm(centre, { lat, lng }) <= CITY_RADIUS_KM) return { lat, lng };
    throw new AppError("VALIDATION_ERROR", `The map pin is more than ${CITY_RADIUS_KM} km from ${city}. Check that lat and lng aren't swapped.`);
  }
  if (typeof lat === "number" || typeof lng === "number") {
    throw new AppError("VALIDATION_ERROR", "A map pin needs both lat and lng.");
  }
  const cleared = lat === null || lng === null;
  return cleared || moved ? centre : {};
}

/** Changes only the fields given; null clears the address, the pin or the budget (D45). */
export async function updateProfile(db: Db, user: User, input: unknown) {
  // One visitor's allergy would hide dishes from all the others (D96). Until the profile page of issue 48.
  if (isDemo(user)) {
    throw new AppError("DEMO_ACCOUNT", "This is a shared demo account, so its profile can't be changed. Sign up for an account of your own to have one that you can.");
  }
  const columns = profileColumns(parse(profileInput, input), user);
  if (Object.values(columns).every((value) => value === undefined)) return profileOf(user);
  const [saved] = await db.update(users).set(columns).where(eq(users.id, user.id)).returning();
  return profileOf(saved!);
}

export const evalOutput = z.object({ token: z.string() });

export const evalInput = z.object({
  diet: z.string().nullish(),
  allergens: z.array(z.string()).nullish(),
  city: z.string().nullish(),
  budget: budget.nullish(),
});

/** Creates a throwaway user for automated tests (D28) and returns its id. Missing fields get a default. */
export async function createEvalUser(db: Db, now: Date, input: unknown): Promise<string> {
  const given = parse(evalInput, input);
  const columns = profileColumns({
    diet: given.diet ?? "nonveg",
    city: given.city ?? "Bengaluru",
    allergens: given.allergens ?? [],
    budget: given.budget,
  });
  const [user] = await db
    .insert(users)
    .values({ ...newUser(columns, now), address_text: `Test address, ${columns.city}`, is_eval: true })
    .returning({ id: users.id });
  return user!.id;
}

/** A row for a new user, who has a city and may have said nothing else. */
export const newUser = (columns: ReturnType<typeof profileColumns>, now: Date) => ({
  ...columns,
  city: columns.city!,
  lat: columns.lat!,
  lng: columns.lng!,
  diet: columns.diet ?? ("nonveg" as const),
  allergens: columns.allergens ?? [],
  created_at: now,
  last_active_at: now,
});
