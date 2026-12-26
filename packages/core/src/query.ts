// Turns a user's words into filters (D30). No fuzzy matching: a word we don't recognise must match a dish name.
import type { dishes } from "@twiggy/db";
import { inLatin } from "./devanagari.ts";
import { type Allergen, toAllergens, unknownAllergen } from "./dietary.ts";
import { type City, toCity } from "./places.ts";
import { keysFor, singular } from "./words.ts";

/** A dataset cuisine and the words for it. "Biryani" is a dish as well, so queries leave it as a word to match. */
export const CUISINE_WORDS = {
  "South Indian": ["south indian"],
  "North Indian": ["north indian"],
  Chinese: ["chinese"],
  "Street Food": ["street food"],
  Healthy: ["healthy"],
  Seafood: ["seafood", "sea food"],
  Biryani: ["biryani"],
  Desserts: ["dessert", "sweet", "meetha", "meethi", "mithai"],
};
export type Cuisine = keyof typeof CUISINE_WORDS;

export type ParsedQuery = {
  /** Every one of these must be in the dish's name. */
  words: string[];
  /** Dishes named after these are left out; see `AVOID_BY_NAME`. */
  avoid_names: Avoided[];
  cuisines: Cuisine[];
  cities: City[];
  exclude: Allergen[];
  warnings: string[];
  veg_type?: typeof dishes.$inferSelect.veg_type;
  /** Set by "no meat" and the like. Unlike `veg_type: "veg"`, it leaves egg dishes in. */
  no_nonveg?: boolean;
  jain_only?: boolean;
  spice_min?: number;
  spice_max?: number;
  max_price?: number;
  max_eta_min?: number;
  fastest_first?: boolean;
};

/**
 * The dishes that "no chicken", "no mutton" and "no paneer" rule out, by name: the dataset doesn't say which meat a dish has, and
 * "no paneer" is about taste, so other dairy stays (D90).
 */
export const AVOID_BY_NAME = {
  chicken: /\bchicken\b/i,
  mutton: /\b(mutton|lamb|goat|rogan josh)\b/i,
  paneer: /\b(paneer|cheese)\b/i,
};
type Avoided = keyof typeof AVOID_BY_NAME;

/** "Meat" rules out every non-veg dish. Fish is an allergen key (G-FISH). */
const AVOID_WORDS: Record<Avoided | "meat", string[]> = {
  chicken: ["chicken"],
  mutton: ["mutton", "lamb", "goat"],
  paneer: ["paneer", "cheese"],
  meat: ["meat", "nonveg"],
};
/** What search can leave out by name, unless the user is allergic to it. */
export const namesToAvoid = (text: string) => keysFor(AVOID_WORDS, text);
type Avoidable = Allergen | keyof typeof AVOID_WORDS;
const toAvoidable = (text: string): Avoidable[] => {
  const names = namesToAvoid(text);
  return names.length > 0 ? names : toAllergens(text);
};
/** After "can't": "can't eat paneer" may be an intolerance, so it rules out the allergen. */
const toAllergensFirst = (text: string): Avoidable[] => {
  const allergens = toAllergens(text);
  return allergens.length > 0 ? allergens : namesToAvoid(text);
};

const NEGATORS = new Set(
  "no not non nothing never without avoid avoiding exclude excluding except minus dont cant cannot hate dislike".split(" "),
);
const SEPARATORS = new Set([",", "and", "or", "nor"]);
const STOPWORDS = new Set(
  (
    "a an the i im ive am are is it its me my we us our you your they them this that these those there " +
    "of for from to in on at by with within under below around near nearby here up " +
    "want wants need needs like love get give show find make order ordering bring send have has had can could would " +
    "please pls some something anything any whatever whichever what which who recommend suggest " +
    "food foods dish dishes meal meals lunch dinner breakfast snack snacks supper eat eating craving hungry " +
    "restaurant restaurants place places office home people person guests " +
    "nice good great best tasty yummy delicious light quick fast very really too so quite bit little just " +
    "budget each apiece per plate total today tonight now arrive arrives arriving deliver delivers delivered delivery rupees rs inr new " +
    "but only pure strictly contain contains containing " +
    "one two three four five six seven eight nine ten couple free allergy allergies allergic intolerant intolerance"
  ).split(" "),
);

/** "peanut allergy" is about the word before it, "allergy to peanuts" about the word after. */
const isAllergyWord = (token: string | undefined) => /^(allerg|intoleran)/.test(token ?? "");

export function parseQuery(query: string): ParsedQuery {
  const parsed: ParsedQuery = { words: [], avoid_names: [], cuisines: [], cities: [], exclude: [], warnings: [] };
  let text = inLatin(query).normalize("NFKC").toLowerCase().replace(/['’]/g, "").replace(/[-_]+/g, " ");
  text = text.replace(/\b(any|every)thing but\b/g, "no").replace(/\bnothing but\b/g, " ");
  text = text.replace(/\b(egg|meat)less\b/g, "$1 free");
  const take = (pattern: RegExp, use: (value: string) => void) => {
    text = text.replace(pattern, (_match, value: string) => {
      use(value);
      return " ";
    });
  };
  text = text.replace(/\b(\d+(?:\.\d+)?) ?k\b/g, (_match, thousands: string) => String(Number(thousands) * 1000));
  const number = (value: string) => Number(value.replaceAll(",", ""));

  // Phrases first, before the text is split into words.
  take(/(?:\b(?:in|within|under|less than) )?\b(\d+) ?min(?:ute)?s?\b/g, (n) => (parsed.max_eta_min = number(n)));
  take(
    /(?:\b(?:under|below|within|(?:less|(?:not|no) more) than|up ?to|max(?:imum)?|budget(?: is| of)?) ?(?:rs\.?|inr|₹)?|\brs\.?|\binr|₹) ?(\d[\d,]*)(?: ?(?:rupees|rs|inr)\b)?/g,
    (n) => (parsed.max_price = number(n)),
  );
  take(/\b(\d[\d,]*) ?(?:rupees|rs|inr)\b/g, (n) => (parsed.max_price = number(n)));
  take(/\b(fastest|quickest|soonest|earliest|asap|as (?:soon|fast|quickly) as possible)\b/g, () => (parsed.fastest_first = true));
  take(/\b(i am|im) (?:a )?non ?veg(?:etarian)?\b/g, () => {}); // what the person eats, not what the dish must be
  text = text.replace(/\bnon ?veg(?:etarian)?\b/g, "nonveg");
  take(/\b(?:not|less|no|non|nothing)(?: (?:too|very|so|that))? (?:spicy|hot)\b/g, () => (parsed.spice_max = 2));

  const tokens = text.replace(/[.;:!?]/g, ",").replaceAll("&", " and ").match(/[\p{L}\p{M}\p{N}]+|,/gu) ?? [];
  const phrase = (start: number, length: number) => tokens.slice(start, start + length).join(" ");

  /** The longest thing `lookup` recognises at `start`, trying two words and then one. */
  const longest = <T>(start: number, lookup: (text: string) => T[]) => {
    for (const length of [2, 1]) {
      const found = lookup(phrase(start, length));
      if (found.length > 0) return { found, end: start + length };
    }
    return { found: [], end: start };
  };
  const cuisinesIn = (text: string) => keysFor(CUISINE_WORDS, text).filter((cuisine) => cuisine !== "Biryani");
  const citiesIn = (text: string) => [toCity(text)].filter((city) => city !== undefined);

  /** Reads "nuts, dairy or soy". After a comma or "and", "prawn curry" is a dish, not the next thing to avoid. */
  const listAt = <T>(start: number, lookup: (text: string) => T[]) => {
    let { found, end } = longest(start, lookup);
    while (found.length > 0) {
      let next = end;
      while (SEPARATORS.has(tokens[next] ?? "")) next++;
      const item = longest(next, lookup);
      const after = tokens[item.end];
      const endsHere = after === undefined || SEPARATORS.has(after) || STOPWORDS.has(after);
      if (next === end || item.found.length === 0 || !(endsHere || tokens[next - 1] === "or")) break;
      found = [...found, ...item.found];
      end = item.end;
    }
    return { found, end };
  };

  const avoid = (items: Avoidable[]) => {
    for (const item of items) {
      if (item === "meat") parsed.no_nonveg = true;
      else if (item === "chicken" || item === "mutton" || item === "paneer") parsed.avoid_names.push(item);
      else parsed.exclude.push(item);
    }
  };
  /** "I'm allergic", without saying to what. Then "no paneer" is about dairy after all. */
  let allergicToIt = false;
  const endsAllergy = (at: number) => isAllergyWord(tokens[at]) && tokens[at + 1] !== "to";

  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i]!;

    // "gluten and dairy free"
    const free = listAt(i, toAvoidable);
    if (free.found.length > 0 && tokens[free.end] === "free") {
      avoid(free.found);
      i = free.end + 1;
      continue;
    }
    // "peanut allergy"
    const allergy = listAt(i, toAllergens);
    if (allergy.found.length > 0 && endsAllergy(allergy.end)) {
      parsed.exclude.push(...allergy.found);
      i = allergy.end + 1;
      continue;
    }
    if (!STOPWORDS.has(token) && !SEPARATORS.has(token) && !NEGATORS.has(token)) {
      if (endsAllergy(i + 1)) throw unknownAllergen(token);
      if (tokens[i + 1] === "free") {
        parsed.warnings.push(`Can't filter for "${token} free".`);
        i += 2;
        continue;
      }
    }

    // "no peanuts", "allergic to soy". An "or" straight after carries the "no" on to the next word.
    if (NEGATORS.has(token) || isAllergyWord(token)) {
      do {
        i++;
        while (STOPWORDS.has(tokens[i] ?? "")) i++;
        const lookup = isAllergyWord(token) ? toAllergens : /^(cant|cannot)$/.test(token) ? toAllergensFirst : toAvoidable;
        const negated = listAt<Avoidable>(i, lookup);
        if (negated.found.length > 0) {
          avoid(negated.found);
          i = negated.end;
        } else if (tokens[i] !== undefined && !SEPARATORS.has(tokens[i]!)) {
          if (isAllergyWord(token)) throw unknownAllergen(tokens[i]!);
          parsed.warnings.push(`Can't filter out "${tokens[i]}".`);
          i++;
        } else if (isAllergyWord(token)) allergicToIt = true;
      } while (tokens[i] === "or" || tokens[i] === "nor");
      continue;
    }

    const cuisine = longest(i, cuisinesIn);
    const city = longest(i, citiesIn);
    if (cuisine.found.length > 0) {
      parsed.cuisines.push(...cuisine.found);
      i = cuisine.end;
      continue;
    }
    if (city.found.length > 0) {
      parsed.cities.push(...city.found);
      i = city.end;
      continue;
    }

    // "10 biryanis" is a quantity, but in "chicken 65" or "Spice House 7" the number belongs to the name.
    const isQuantity = /^\d+$/.test(token) && !parsed.words.includes(singular(tokens[i - 1] ?? ""));
    if (token === "spicy" || token === "hot") parsed.spice_min = 3;
    else if (token === "mild") parsed.spice_max = 1;
    else if (["veg", "vegetarian", "veggie"].includes(singular(token))) parsed.veg_type = "veg";
    else if (token === "nonveg") parsed.veg_type ??= "nonveg"; // "veg" wins, whichever comes first
    else if (token === "jain") parsed.jain_only = true;
    else if (!isQuantity && !STOPWORDS.has(token) && !SEPARATORS.has(token)) parsed.words.push(singular(token));
    i++;
  }

  if (allergicToIt && parsed.avoid_names.includes("paneer")) parsed.exclude.push("dairy");
  parsed.exclude = [...new Set(parsed.exclude)].sort();
  parsed.avoid_names = [...new Set(parsed.avoid_names)];
  return parsed;
}
