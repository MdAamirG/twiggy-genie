import { dishes, eq, inArray, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { ALLERGEN_WORDS, allergensOf, blockedReason, toExclusions } from "./dietary.ts";
import { eaterOf } from "./eater.ts";
import { parse, unknownValue } from "./errors.ts";
import { etaMin } from "./eta.ts";
import { isOrderable, isWithinHours } from "./hours.ts";
import { AVOID_BY_NAME, CUISINE_WORDS, parseQuery } from "./query.ts";
import { publicRestaurant, restaurantOutput } from "./restaurant.ts";
import { keysFor, singular } from "./words.ts";

const MAX_RESTAURANTS = 10;
/** For the home page (D74). A city has 20. */
const MAX_ON_HOME_PAGE = 20;
const DISHES_EACH = 3;

export const searchInput = z.object({
  query: z
    .string()
    .optional()
    .describe('What the user wants, for example "paneer biryani" or a restaurant\'s full name. Every word must match'),
  cuisine: z.string().optional().describe(`One of: ${Object.keys(CUISINE_WORDS).join(", ")}`),
  veg_only: z.boolean().optional(),
  max_price: z.number().positive().optional().describe("Rupees, per dish"),
  min_rating: z.number().optional().describe("Lowest restaurant rating, out of 5"),
  max_eta_min: z.number().positive().optional().describe("Longest delivery time, in minutes"),
  spice_min: z.number().optional().describe("0 (none) to 5 (very hot). Spicy means 3 or more"),
  spice_max: z.number().optional().describe("0 (none) to 5 (very hot). Mild means 1 or less"),
  fastest_first: z
    .boolean()
    .optional()
    .describe("Compare all options by delivery time, not only the best rated. Set it when the user wants the fastest, and take the first"),
  exclude_allergens: z
    .array(z.string())
    .optional()
    .describe("Every allergy or ingredient to avoid the user has mentioned, in their words. Adds to their profile"),
  limit: z.number().int().positive().optional().describe(`Restaurants to return: 5 by default, ${MAX_RESTAURANTS} at most`),
});

export const searchOutput = z.object({
  restaurants: z.array(
    restaurantOutput.extend({
      eta_min: z.number().describe("Minutes until delivery for the fastest dish listed"),
      dishes: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          price: z.number().describe("Rupees"),
          veg_type: z.enum(dishes.veg_type.enumValues),
          spice_level: z.number(),
          allergens: z.array(z.string()),
          rating: z.number(),
          eta_min: z.number(),
          variant_count: z.number().describe("Matching sizes of this dish here. The cheapest is shown, or the fastest with fastest_first; get_menu has the rest"),
        }),
      ),
    }),
  ),
  excluded_summary: z
    .object({ count: z.number(), reasons: z.array(z.object({ reason: z.string(), count: z.number() })) })
    .describe("Matching dishes left out because they aren't safe for this user"),
  warnings: z.array(z.string()).describe("Parts of the request that couldn't be applied. Tell the user"),
  hint: z.string().optional().describe("When nothing was found: why, and what to change"),
});

type Candidate = {
  dish: typeof dishes.$inferSelect;
  restaurant: typeof restaurants.$inferSelect;
  eta_min: number;
};
/** `relax` names the filter in a hint. Filters without one are about diet, which we never suggest dropping. */
type Filter = { keep: (candidate: Candidate) => boolean; relax?: string };

export const browseInput = searchInput.omit({ limit: true });

export const browseOutput = searchOutput.extend({
  restaurants: z.array(
    searchOutput.shape.restaurants.element.extend({ safe_dishes: z.number().describe("How many of its dishes this user can order, whatever was searched for. Sizes count once") }),
  ),
});

/** The same search for the home page, with more results, and how much of each menu the user can have. */
export async function browseRestaurants(ctx: Context, input: unknown): Promise<z.output<typeof browseOutput>> {
  const found = await searchRestaurants(ctx, { ...parse(browseInput, input), limit: MAX_ON_HOME_PAGE }, MAX_ON_HOME_PAGE);
  const eater = await eaterOf(ctx.db, ctx.user);
  const menus = await ctx.db.select().from(dishes).where(inArray(dishes.restaurant_id, found.restaurants.map(({ id }) => id)));
  const safeIn = (id: string) => new Set(menus.filter((dish) => dish.restaurant_id === id && !blockedReason(dish, eater)).map(({ name }) => withoutSize(name))).size;
  return { ...found, restaurants: found.restaurants.map((restaurant) => ({ ...restaurant, safe_dishes: safeIn(restaurant.id) })) };
}

/** In the hint of an empty search, right before the dishes to go on with. */
export const CLOSEST = "the closest one here";

/** Safe dishes from orderable restaurants in the user's city. How a query is read: D30. */
export async function searchRestaurants(ctx: Context, input: unknown, max = MAX_RESTAURANTS): Promise<z.output<typeof searchOutput>> {
  const { db, user, now } = ctx;
  const args = parse(searchInput, input);
  const cuisine = args.cuisine === undefined ? undefined : keysFor(CUISINE_WORDS, args.cuisine)[0];
  if (args.cuisine !== undefined && !cuisine) throw unknownValue("cuisine", args.cuisine, CUISINE_WORDS);

  const [allRestaurants, inCity] = await Promise.all([
    db.select().from(restaurants),
    db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
      .where(eq(restaurants.city, user.city)),
  ]);

  // A restaurant's full name is taken out first, so that its words aren't read as food.
  let query = args.query ?? "";
  const named = allRestaurants.find(({ name }) => {
    const rest = query.replace(new RegExp(`\\b${name.split(/\W+/).join("\\W+")}\\b`, "i"), " ");
    const found = rest !== query;
    query = rest;
    return found;
  });
  const asked = parseQuery(query);
  const eater = await eaterOf(db, user, [...asked.exclude, ...toExclusions(args.exclude_allergens ?? [])]);

  const candidates: Candidate[] = inCity
    .filter(({ restaurant }) => isOrderable(restaurant, ctx))
    .map((row) => ({ ...row, eta_min: etaMin(row.dish.prep_minutes, row.restaurant, user) }));

  const veg_type = args.veg_only ? "veg" : asked.veg_type;
  const max_price = Math.min(args.max_price ?? Infinity, asked.max_price ?? Infinity);
  const max_eta_min = Math.min(args.max_eta_min ?? Infinity, asked.max_eta_min ?? Infinity);
  const spice_min = Math.max(args.spice_min ?? 0, asked.spice_min ?? 0);
  const spice_max = Math.min(args.spice_max ?? 5, asked.spice_max ?? 5);
  const { min_rating = 0 } = args;
  const filters: Filter[] = [
    { keep: ({ dish }) => !veg_type || dish.veg_type === veg_type },
    { keep: ({ dish }) => !asked.no_nonveg || dish.veg_type !== "nonveg" },
    { keep: ({ dish }) => !asked.avoid_names.some((name) => AVOID_BY_NAME[name].test(dish.name)) },
    { keep: ({ dish }) => !asked.jain_only || dish.jain_friendly },
    { keep: ({ restaurant }) => !named || restaurant.id === named.id, relax: `the restaurant ${named?.name}` },
    { keep: ({ restaurant }) => !cuisine || restaurant.cuisine === cuisine, relax: `the cuisine ${cuisine}` },
    {
      keep: ({ restaurant }) => asked.cuisines.length === 0 || asked.cuisines.some((c) => c === restaurant.cuisine),
      relax: `the cuisine ${asked.cuisines.join(" or ")}`,
    },
    { keep: ({ restaurant }) => restaurant.rating >= min_rating, relax: `the lowest rating of ${min_rating}` },
    { keep: ({ dish }) => dish.price <= max_price, relax: `the price limit of ₹${max_price}` },
    { keep: ({ eta_min }) => eta_min <= max_eta_min, relax: `the time limit of ${max_eta_min} minutes` },
    {
      keep: ({ dish }) => dish.spice_level >= spice_min && dish.spice_level <= spice_max,
      relax: `the spice level of ${spice_min} to ${spice_max}`,
    },
  ];
  const byWord: Filter[] = asked.words.map((word) => ({
    keep: ({ dish }) => wordsIn(dish.name).includes(word),
    relax: `the word "${word}"`,
  }));

  const safe: Candidate[] = [];
  const excluded = new Map<string, number>();
  const unsafeCuisines = new Set<string>();
  for (const candidate of candidates.filter((c) => [...filters, ...byWord].every((f) => f.keep(c)))) {
    const reason = blockedReason(candidate.dish, eater);
    if (reason) {
      excluded.set(reason, (excluded.get(reason) ?? 0) + 1);
      unsafeCuisines.add(candidate.restaurant.cuisine);
    } else safe.push(candidate);
  }

  const similar = "search again for something similar. Offer only a dish that search returns.";
  /**
   * The safe dishes that share the most words with the query, or else come from the same cuisine as the unsafe ones. Without them, a
   * model suggests a dish from its own memory, or gives up.
   */
  function closest() {
    const wordsOf = (c: Candidate) => byWord.filter((f) => f.keep(c)).length;
    const allowed = byWord.length > 0 ? candidates.filter((c) => filters.every((f) => f.keep(c)) && !blockedReason(c.dish, eater)) : [];
    const most = Math.max(...allowed.map(wordsOf));
    const others = most > 0 ? allowed : allowed.filter((c) => unsafeCuisines.has(c.restaurant.cuisine));
    const found = rank(others.filter((c) => wordsOf(c) === most), now).flatMap((r) => r.dishes);
    const different = found.filter(({ name }, at) => found.findIndex((other) => withoutSize(other.name) === withoutSize(name)) === at);
    if (different.length === 0) return similar;
    return `go on with ${CLOSEST}: ${different.slice(0, 3).map(({ id, name }) => `${name} (${id})`).join(", ")}.`;
  }
  async function hint(): Promise<string | undefined> {
    if (safe.length > 0) return undefined;
    if (named && named.city !== user.city) {
      return `${named.name} is in ${named.city}. Search only covers the user's city, ${user.city}.`;
    }
    if (named && !isOrderable(named, ctx)) return `${named.name} isn't taking orders now.`;
    if (excluded.size > 0) {
      return "Dishes match, but none is safe for this user, so don't offer them. Say why, then " + closest();
    }
    // A word that is in no dish name anywhere may be an allergy or diet we failed to read ("vegan", "make me sick").
    const names = await db.selectDistinct({ name: dishes.name }).from(dishes);
    const foodWords = new Set(names.flatMap(({ name }) => wordsIn(name)));
    const unknown = asked.words.filter((word) => !foodWords.has(word));
    if (unknown.length > 0) {
      return (
        `No dish anywhere has ${unknown.map((word) => `"${word}"`).join(", ")} in its name, and no restaurant has exactly that name. Don't just leave it out. ` +
        `If it is a dish, nobody here sells it: ${similar} If it is a restaurant, say that there is none by that name. ` +
        `If it may be an allergy or a diet, ask the user what they meant: only these can be avoided, with exclude_allergens: ${Object.keys(ALLERGEN_WORDS).join(", ")}.`
      );
    }
    if (candidates.some((c) => [...filters, ...byWord].every((f) => !f.relax || f.keep(c)))) {
      return "Dishes match, but none fits the diet given in this search. Say so, then " + closest();
    }
    const notDiet = "That has nothing to do with the user's diet or allergies.";
    const kinds = cuisine ? [cuisine] : asked.cuisines;
    if (kinds.length > 0 && !candidates.some(({ restaurant }) => kinds.some((kind) => kind === restaurant.cuisine))) {
      return `No ${kinds.join(" or ")} restaurant in ${user.city} is taking orders now. ${notDiet} Say so, and suggest another cuisine. If the user wants a certain dish, ${similar}`;
    }
    const all = [...filters, ...byWord];
    const relaxable = all.filter(
      (filter) =>
        filter.relax &&
        candidates.some((c) => all.every((f) => f === filter || f.keep(c)) && !blockedReason(c.dish, eater)),
    );
    const noDish = relaxable.every((filter) => byWord.includes(filter));
    return relaxable.length > 0
      ? `Nothing in ${user.city} matches everything. ${notDiet} Dropping any one of these would find something: ${relaxable.map((f) => f.relax).join("; ")}.${noDish ? ` If the user wants a certain dish, it can't be had: say so, then ${closest()}` : ""}`
      : `No restaurant taking orders in ${user.city} has this now. ${notDiet} ${byWord.length > 0 ? `Say so, then ${closest()} Or try` : "Try"} a dish name or a cuisine: ${Object.keys(CUISINE_WORDS).join(", ")}.`;
  }

  const otherCities = asked.cities.filter((city) => city !== user.city);
  return searchOutput.parse({
    restaurants: rank(safe, now, args.fastest_first || asked.fastest_first).slice(0, Math.min(args.limit ?? 5, max)),
    excluded_summary: {
      count: [...excluded.values()].reduce((sum, count) => sum + count, 0),
      reasons: [...excluded].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    },
    warnings: [
      ...asked.warnings,
      ...otherCities.map((city) => `Search only covers ${user.city}, not ${city}.`),
    ],
    hint: await hint(),
  });
}

export const withoutSize = (name: string) => name.replace(/ \(.*\)$/, "");
const wordsIn = (name: string) => name.toLowerCase().split(/\W+/).map(singular);

/** One entry per restaurant: those inside their listed hours first, then the best rated, then the fastest. Or simply the fastest. */
function rank(found: Candidate[], now: Date, fastestFirst = false) {
  return [...Map.groupBy(found, (c) => c.restaurant.id).values()]
    .map((matches) => {
      const shown = groupSizes(matches, fastestFirst).slice(0, DISHES_EACH);
      return { ...publicRestaurant(matches[0]!.restaurant), eta_min: Math.min(...shown.map((d) => d.eta_min)), dishes: shown };
    })
    .sort(
      (a, b) =>
        (fastestFirst && a.eta_min - b.eta_min) ||
        Number(isWithinHours(b.open_hours, now)) - Number(isWithinHours(a.open_hours, now)) ||
        b.rating - a.rating ||
        a.eta_min - b.eta_min ||
        a.id.localeCompare(b.id),
    );
}

/** "Dosa (Large)" and "Dosa (Combo)" become one entry, the cheapest. Best rated first. Or both by delivery time. */
function groupSizes(matches: Candidate[], fastestFirst: boolean) {
  return [...Map.groupBy(matches, ({ dish }) => withoutSize(dish.name)).values()]
    .map((sizes) => {
      const ordered = sizes.toSorted((a, b) => (fastestFirst && a.eta_min - b.eta_min) || a.dish.price - b.dish.price);
      const { dish, eta_min } = ordered[0]!;
      return { ...dish, allergens: allergensOf(dish), eta_min, variant_count: sizes.length };
    })
    .sort((a, b) => (fastestFirst && a.eta_min - b.eta_min) || b.rating - a.rating || a.price - b.price || a.id.localeCompare(b.id));
}
