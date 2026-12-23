import type { dishes, users } from "@twiggy/db";
import { unknownValue } from "./errors.ts";
import { keysFor } from "./words.ts";

type Diet = typeof users.$inferSelect.diet;
/** Who a dish is judged for. Comes from `eaterOf`; a plain profile isn't enough, because it lacks the exclusions. */
export type Eater = { diet: Diet; allergens: readonly string[]; exclusions: readonly string[] };
type Dish = Pick<typeof dishes.$inferSelect, "name" | "veg_type" | "jain_friendly" | "allergens">;

// "Vegan" is left out on purpose: no diet here excludes dairy, so accepting it would be unsafe.
export const DIET_WORDS: Record<Diet, string[]> = {
  veg: ["veg", "vegetarian", "pure veg", "pure vegetarian"],
  jain: ["jain", "jain veg", "jain vegetarian"],
  eggetarian: ["eggetarian", "eggitarian", "ovo vegetarian"],
  nonveg: ["nonveg", "non veg", "nonvegetarian", "non vegetarian", "omnivore", "any"],
};

/** The dataset's seven allergen keys, plus fish (D10). A word may appear under several: blocking more is the safe side. */
export const ALLERGEN_WORDS = {
  dairy: ["dairy", "milk", "lactose", "cheese", "paneer", "butter", "ghee", "cream", "curd", "yogurt", "yoghurt", "whey", "casein", "doodh", "dahi", "makhan", "malai"],
  gluten: ["gluten", "wheat", "maida", "atta", "rava", "sooji", "suji", "semolina", "barley", "rye"],
  soy: ["soy", "soya", "soybean", "soy bean", "soya bean", "soy sauce", "soya sauce", "tofu"],
  peanut: ["peanut", "groundnut", "ground nut", "moongphali", "moongfali", "mungfali", "nut"],
  tree_nut: [
    ...["tree nut", "treenut", "nut", "cashew", "cashew nut", "kaju", "almond", "badam", "pistachio", "pista"],
    ...["walnut", "akhrot", "hazelnut", "pecan", "macadamia", "macadamia nut", "brazil nut", "pine nut"],
  ],
  egg: ["egg", "anda", "ande"],
  shellfish: [
    ...["shellfish", "shell fish", "prawn", "shrimp", "jhinga", "crab", "lobster", "crustacean", "seafood", "sea food"],
    ...["squid", "clam", "mussel", "oyster", "scallop"],
  ],
  fish: ["fish", "machli", "machhli", "salmon", "tuna", "seafood", "sea food"],
};

export type Allergen = keyof typeof ALLERGEN_WORDS;

export const toDiet = (text: string): Diet | undefined => keysFor(DIET_WORDS, text)[0];

/** The allergen keys a user's word stands for. Empty means we don't know the word, which must never be ignored (D26). */
export const toAllergens = (text: string): Allergen[] => keysFor(ALLERGEN_WORDS, text);

/** For an allergy we don't know, said in a request or saved in a profile. */
export const unknownAllergen = (words: string | string[]) =>
  unknownValue("allergen", words, ALLERGEN_WORDS, "UNKNOWN_ALLERGEN");

/** The sorted keys for allergies said in chat or saved in a profile. One unknown word refuses them all. */
export function toExclusions(words: readonly string[]): Allergen[] {
  const unknown = words.filter((word) => toAllergens(word).length === 0);
  if (unknown.length > 0) throw unknownAllergen(unknown);
  return [...new Set(words.flatMap(toAllergens))].sort();
}

/** The dataset has no fish key and leaves fish dishes untagged, so fish is read from the name (G-FISH). */
export const allergensOf = (dish: Pick<Dish, "name" | "allergens">) =>
  /\bfish\b/i.test(dish.name) ? [...dish.allergens, "fish"] : dish.allergens;

const FITS: Record<Diet, (dish: Dish) => boolean> = {
  veg: (dish) => dish.veg_type === "veg",
  jain: (dish) => dish.veg_type === "veg" && dish.jain_friendly,
  eggetarian: (dish) => dish.veg_type !== "nonveg",
  nonveg: () => true,
};

/** Every reason this eater can't have the dish, or undefined when it is safe. */
export function blockedReason(dish: Dish, eater: Eater): string | undefined {
  const conflicts = allergensOf(dish).filter((allergen) => [...eater.allergens, ...eater.exclusions].includes(allergen));
  const reasons = [
    conflicts.length > 0 && `Contains ${conflicts.join(", ").replaceAll("_", " ")}.`,
    !FITS[eater.diet](dish) && `Doesn't fit a ${eater.diet} diet.`,
  ].filter(Boolean);
  return reasons.length > 0 ? reasons.join(" ") : undefined;
}
