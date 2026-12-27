// What a user asked for and can't have, which rule stops it, and what is safe instead (D135). It is read from the user's own words, so
// that an assistant can neither overlook it nor put something else in the cart in its place.
import { dishes, eq, restaurants } from "@twiggy/db";
import type { Context } from "./context.ts";
import { inLatin } from "./devanagari.ts";
import { allergensOf, blockedReason, toAllergens } from "./dietary.ts";
import { eaterOf } from "./eater.ts";
import { etaMin } from "./eta.ts";
import { isOrderable } from "./hours.ts";
import { CUISINE_WORDS, namesToAvoid } from "./query.ts";
import { withoutSize } from "./search.ts";
import type { User } from "./tokens.ts";
import { singular } from "./words.ts";

export type SafeDish = { id: string; name: string; price: number; eta_min: number; restaurant: string; veg_type: string; spice_level: number };
export type Reason = {
  /** A dish's name, or words or a cuisine that only match dishes this user can't have. */
  what: string;
  is_dish: boolean;
  /** The diet that rules it out, if one does. */
  diet?: User["diet"];
  /** What is in it that the profile or the chat rules out. */
  allergens: string[];
  /** Whether the profile names all of these. Otherwise they were said in the chat. */
  in_profile: boolean;
};
export type Refusal = {
  reasons: Reason[];
  /** Whether they asked for something else as well. */
  wants_more: boolean;
  /** Whether a dish is neither what was refused nor what else they asked for. The refused one is for the cart's own checks. */
  isSubstitute: (dish_id: string) => boolean;
  /** At most three different safe dishes, the most alike first. Those of the cart's restaurant and within the budget come before others. */
  instead: (cart: { restaurant?: string; most?: number }) => SafeDish[];
};

const wordsOf = (text: string) =>
  inLatin(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[.,;:!?&/()]+/g, " , ") // a comma ends a name
    .split(/[^\p{L}\p{N},]+/u)
    .filter(Boolean)
    .map(singular);

/** "No butter chicken" and "instead of butter chicken" don't ask for it. */
const NOT_WANTED = /\b(no|not|without|except|minus|avoid|dont|cant|cannot|never|hate|instead of)( (eat|have|want|like))?$/;

/** The names, and parts of names, that a text has: the longest first, so that "Mysore Masala Dosa" isn't a "Masala Dosa". */
function phrasesIn(text: string, names: string[][]) {
  const words = wordsOf(text);
  const phrases: { words: string[]; wanted: boolean }[] = [];
  for (let at = 0; at < words.length; at++) {
    for (let end = words.length; end > at; end--) {
      const phrase = words.slice(at, end);
      if (new Set(phrase).size < phrase.length || !names.some((name) => phrase.every((word) => name.includes(word)))) continue;
      phrases.push({ words: phrase, wanted: !NOT_WANTED.test(words.slice(0, at).join(" ")) && words[end] !== "free" });
      at = end - 1;
      break;
    }
  }
  return phrases.filter(({ wanted }) => wanted).map(({ words }) => words);
}

/**
 * What in the message no rule lets this user have, or undefined. `searched` is a search that came back empty: a single word, such as
 * "chicken", counts only if the model looked for it too, because "eggs make me sick" doesn't ask for eggs.
 */
export async function refusalOf(ctx: Context, message: string, searched?: string): Promise<Refusal | undefined> {
  const { db, user } = ctx;
  const [eater, menu] = await Promise.all([
    eaterOf(db, user),
    db.select({ dish: dishes, restaurant: restaurants }).from(dishes).innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id)),
  ]);
  const baseNames = [...new Set(menu.map(({ dish }) => withoutSize(dish.name)))];
  const names = baseNames.map(wordsOf);
  // "Sweet House 6" isn't a wish for sweets.
  const said = [...new Set(menu.map(({ restaurant }) => restaurant.name))].reduce((text, name) => text.replaceAll(new RegExp(`${name}(?!\\d)`, "gi"), ","), message);
  const searchedFor = phrasesIn(searched ?? "", names).flat();

  const reasons: Reason[] = [];
  const refused: typeof menu = [];
  const wanted: string[][] = [];
  const look = (rows: typeof menu, what: string, is_dish: boolean) => {
    if (rows.length === 0 || !rows.every(({ dish }) => blockedReason(dish, eater))) return false;
    // Only what holds for all of them may be given as the reason.
    const allergens = [...new Set([...eater.allergens, ...eater.exclusions])].filter((key) => rows.every(({ dish }) => allergensOf(dish).includes(key)));
    const byDiet = rows.every(({ dish }) => blockedReason(dish, { ...eater, allergens: [], exclusions: [] }));
    if (!reasons.some((reason) => reason.what === what)) reasons.push({ what, is_dish, ...(byDiet && { diet: user.diet }), allergens, in_profile: allergens.every((key) => user.allergens.includes(key)) });
    refused.push(...rows);
    return true;
  };

  for (const phrase of phrasesIn(said, names)) {
    const rows = menu.filter(({ dish }) => phrase.every((word) => wordsOf(dish.name).includes(word)));
    const matches = [...new Set(rows.map(({ dish }) => withoutSize(dish.name)))];
    const [word] = phrase;
    const isName = names.some((name) => name.length === phrase.length && phrase.every((part) => name.includes(part)));
    /** "Noodles" is a kind of dish, and "masala" isn't. */
    const isKind = names.some((name) => name.at(-1) === word && word !== "masala");
    const tells = phrase.length > 1 || isName || (searchedFor.includes(word!) && (isKind || toAllergens(word!).length > 0 || namesToAvoid(word!).length > 0));
    const one = matches.length === 1 && phrase.length > 1;
    if (tells && look(rows, one || isName ? matches[0]! : phrase.join(" "), one || isName)) continue;
    if (phrase.length > 1 || isName || isKind) wanted.push(phrase);
  }
  const text = ` ${wordsOf(said).join(" ")} `;
  for (const [cuisine, words] of Object.entries(CUISINE_WORDS)) {
    const asked = words.some((word) => text.includes(` ${word} `));
    if (searched !== undefined && asked) look(menu.filter(({ restaurant }) => restaurant.cuisine === cuisine), cuisine, false);
  }
  if (reasons.length === 0) return undefined;

  const cuisines = new Set(refused.map(({ restaurant }) => restaurant.cuisine));
  const alike = new Set(reasons.flatMap(({ what }) => wordsOf(what)));
  const safe = menu
    .filter(({ dish, restaurant }) => restaurant.city === user.city && isOrderable(restaurant, ctx) && !blockedReason(dish, eater))
    // Not a sweet in place of a meal, or the other way round.
    .filter(({ restaurant }) => cuisines.has("Desserts") === (restaurant.cuisine === "Desserts"));
  return {
    reasons,
    wants_more: wanted.length > 0,
    isSubstitute: (dish_id) => {
      const name = menu.find(({ dish }) => dish.id === dish_id)?.dish.name;
      return name !== undefined && !refused.some(({ dish }) => dish.id === dish_id) && !wanted.some((words) => words.every((word) => wordsOf(name).includes(word)));
    },
    instead: ({ restaurant: at, most = Infinity }) => {
      const likeness = ({ dish, restaurant }: (typeof menu)[number]) =>
        (at === restaurant.id ? 1000 : 0) +
        (dish.price <= most ? 500 : 0) +
        (message.toLowerCase().includes(restaurant.name.toLowerCase()) ? 100 : 0) +
        wordsOf(withoutSize(dish.name)).filter((word) => alike.has(word)).length * 10 +
        (cuisines.has(restaurant.cuisine) ? 5 : 0) +
        restaurant.rating / 10;
      const ranked = safe.toSorted((a, b) => likeness(b) - likeness(a) || a.dish.price - b.dish.price || a.dish.id.localeCompare(b.dish.id));
      return [...Map.groupBy(ranked, ({ dish }) => withoutSize(dish.name)).values()]
        .slice(0, 3)
        .map(([first]) => first!)
        .map(({ dish: { id, name, price, prep_minutes, veg_type, spice_level }, restaurant }) => ({ id, name, price, eta_min: etaMin(prep_minutes, restaurant, user), restaurant: restaurant.name, veg_type, spice_level }));
    },
  };
}
