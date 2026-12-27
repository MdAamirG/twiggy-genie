// What code reads in a user's message to Genie. Every list is fixed: a phrase it misses costs one more question, and one it
// wrongly accepts would order food or empty a cart without the user's agreement.
import { inLatin, knownInLatin } from "./devanagari.ts";
import { type Allergen, toAllergens } from "./dietary.ts";
import { namesToAvoid, parseQuery } from "./query.ts";
import { singular } from "./words.ts";

/** Lower case, in Latin letters, without punctuation, skin tones and double spaces. "don't" becomes "dont". */
const plain = (message: string, latin = inLatin) =>
  latin(message)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[\p{P}\p{Emoji_Modifier}\s]+/gu, " ")
    .trim();

const YES = new Set([
  ...["yes", "yep", "yeah", "yes please", "yes place it", "yes do it", "yes go ahead", "yes order it", "yes confirm"],
  ...["ok do it", "go ahead", "place it", "order it", "confirm", "👍"],
  ...["haan", "ha ji", "haan ji", "ji haan", "haan kar do", "haan order kar do", "theek hai", "kar do", "order kar do"],
]);

/** Whether the whole message is a yes (D49). "ok" isn't, and neither is anything with more to say. */
export const isYes = (message: string) => YES.has(plain(message, knownInLatin));

const NO = new Set([
  ...["no", "nope", "no thanks", "no thank you", "not now", "leave it", "no leave it", "dont", "dont order", "dont order it", "dont place it", "no dont", "👎"],
  ...["nahi", "nahin", "ji nahi", "nahi ji", "abhi nahi", "nahi abhi nahi", "nahi chahiye", "rehne do", "nahi rehne do", "mat karo", "nahi mat karo", "order mat karo"],
]);

/** Whether the whole message only turns a preview down (D123). With anything more to say, or with "cancel" in it, it isn't. */
export const isNo = (message: string) => NO.has(plain(message, knownInLatin));

const CHANGE_RESTAURANT = [
  /\b(change|switch)( to)?( the| my| a)?( different| another| other| new)? (restaurant|place)\b/,
  /\b(different|another|dusr[aei]) (restaurant|place)\b/,
  /\b(empty|clear|replace)( my| the| this)?( whole)? cart\b/,
  /\bstart over\b/,
  /\brestaurant (change|badal|badl)/,
  /\bcart (khaa?li|saaf|empty|clear) kar/,
];
/** A refusal, an addition to the cart or a question about it, but not an instruction to empty it. */
const NOT_A_CHANGE = /\b(dont|do not|not|never|no|nahi|mat|also|too|as well|bhi|did|was|why|is)\b/;

const MILDER = [
  /\b(less|not (so|too|that|as|very)) (spicy|hot)\b/,
  /\bmilder\b/,
  /\btoo (spicy|hot)\b/,
  /\b(kam|itn[aei]) (spicy|t[ei]+kh?h?[aei]|mirchi?)\b/,
  /\b(spicy|t[ei]+kh?h?[aei]|mirchi?) (thod[aei] )?kam\b/,
  /\b(bahut|bohot|zyada) (zyada )?(spicy|t[ei]+kh?h?[aei]) (hai|tha|thi|lag)/,
];

/** Whether the user finds a dish too hot, or wants a milder one than they have (D54). */
export const asksForMilder = (message: string) => {
  const text = plain(message);
  return !/\bnot less\b/.test(text) && MILDER.some((pattern) => pattern.test(text));
};

/** Whether the user asks for another restaurant, which empties the cart. Naming one isn't enough, and nor is "instead" (D67). */
export function asksToChangeRestaurant(message: string) {
  const text = plain(message);
  return !NOT_A_CHANGE.test(text) && CHANGE_RESTAURANT.some((pattern) => pattern.test(text));
}

/** Words that are Hindi and nothing else. "main", "do", "me", "to" and "hi" are English too, and "mein" is a noodle. */
const HINDI = new Set(
  (
    "hai hain nahi nahin kuch kuchh mujhe muje chahiye chaiye karo kardo karna karke haan bhai yaar meetha mithai teekha tikha " +
    "mangwa mangwao mangao manga bhej bhejo khana khane khaana aur wala wali wale kya kaise kitna kitne kitni kab kahan " +
    "ka ki ke ko se bhi mat bina dena dedo rehne accha acha theek thik jaldi zyada thoda thodi abhi mera meri mere hum aap yeh woh " +
    "hoga lagega raha rahi rahe sakte koi sab ek dusra dusre badlo badal kar isko usko hata hatao itna itni itne"
  ).split(" "),
);

export type Language = "English" | "Hinglish";

/** The language to answer a message in. English unless the message itself is Hindi, in either script. */
export const languageOf = (message: string): Language =>
  /\p{Script=Devanagari}/u.test(message) || plain(message).split(" ").some((word) => HINDI.has(word)) ? "Hinglish" : "English";

const LEAVES_CHOICE = [
  /\b(you|u|genie) (can )?(choose|pick|decide|suggest)\b/,
  /\b(anything|whatever|whichever|any (dish|one|of (them|these|those))|surprise me|up to you|no preference)\b/,
  /\b(fastest|quickest|cheapest|best rated|top rated)\b/,
  /\b(kuch bhi|koi bhi|jo bhi|sabse|(tum|aap) (hi )?(batao|chuno|dekh lo))\b/,
];
/** Whether Genie may pick, so that it mustn't ask. "Anything sweet" still names a craving, and so gets a choice. */
export const leavesChoice = (message: string) => {
  const text = plain(message);
  return !/\banything (but|except|sweet|spicy|light|healthy|nice|good|else)\b/.test(text) && LEAVES_CHOICE.some((pattern) => pattern.test(text));
};

/** Undefined if the message names an allergy that we can't check, which a search refuses. Genie has to answer it all the same. */
function read(message: string) {
  try {
    return parseQuery(message);
  } catch {
    return undefined;
  }
}

/** "from Sweet Co 111", which says nothing about sweets. Every name is two words and a number. */
const FROM_RESTAURANT = /\bfrom \w+ \w+ \d+\b/gi;

/** Whether the user wants something sweet. Only some restaurants sell sweets, and they sell nothing else. */
export const wantsSweets = (message: string) =>
  read(message.replace(FROM_RESTAURANT, " "))?.cuisines.includes("Desserts") ?? false;

/** Whether the user talks about what they always order (D81). */
export const asksForUsual = (message: string) => /\b(usual|the same as (always|last time)|hamesha|har baar|roz ?wala|pichl[ei] baar)\b/.test(plain(message));

type ActiveOrder = { order_id: string; restaurant: string };
/** The question Genie asked last, if it was which order to cancel: each button's message, and the order it stands for. */
type Answers = { message: string; order_id?: string }[];

const CANCEL = /\b(cancel|cancle)\b/;
const ALL = /\b(all|both|everything|dono|sab|sabhi|saare)\b/;
/** A refusal or a question. "Can I cancel?" isn't an instruction yet. */
const NOT_A_CANCEL = /\b(dont|do not|not|never|no|nahi|mat|rehne|keep|none|neither|forget|leave|did|was|were|why|kya|kyun?|is|if|how|(can|could|may|should) i)\b/;

/**
 * Which of the active orders the user's message lets Genie cancel, and how many of them (D87). A cancelled order can't be brought
 * back, so if this gives none, Genie asks.
 */
export function ordersToCancel(
  message: string,
  active: ActiveOrder[],
  { answers, inCart = false, previewed = false }: { answers?: Answers; inCart?: boolean; previewed?: boolean } = {},
): { ids: string[]; most: number } {
  const these = (ids: string[], most = ids.length) => ({ ids, most });
  const text = plain(message);
  const offered = (answers ?? []).flatMap(({ order_id }) => order_id ?? []);
  const tapped = answers?.find((answer) => plain(answer.message) === text);
  if (tapped) return these(tapped.order_id ? [tapped.order_id] : []);
  if (isYes(message)) return these(offered.length === 1 ? offered : []);
  if (NOT_A_CANCEL.test(text) || previewed || (!CANCEL.test(text) && offered.length < 2)) return these([]);

  if (ALL.test(text)) return these(active.map(({ order_id }) => order_id), Infinity);
  const named = active.filter(({ restaurant }) => ` ${text} `.includes(` ${plain(restaurant)} `));
  if (named.length === 1) return these([named[0]!.order_id]);
  if (offered.length > 1) return these(offered, 1); // "the second one": the model works out which
  if (offered.length === 1) return these(offered);
  // With food in the cart, "cancel it" may be about that.
  return these(active.length === 1 && (!inCart || /\border\b/.test(text)) ? [active[0]!.order_id] : []);
}

/** What a user is allergic to: the keys we can check, and in the user's words, what we can't. */
export type Allergies = { known: Allergen[]; unknown: string[] };

/** Words around an allergy that never name one. */
const NOT_A_FOOD = new Set(
  (
    "a an the i im ive am are is was be it its this that these those my me we our us you your he she his her they their who which what how if " +
    "have has had having got get with also and or but to of for from in on at about under below within around near less than any some all other no not " +
    "every both only just too really very again now today tonight instead then so because since do does did can could would want need like love give show " +
    "severe serious bad mild slight strong terrible huge known common food foods dish dishes product products item items allergy allergies allergic allergen " +
    "allergens intolerant intolerance please pls plz thanks find order check checking handle list tell avoid consider mind remember update save add added " +
    "remove filter something anything nothing none things stuff one two make " +
    "mujhe muje mere meri mera mein main hum humko hai hain hu hoon ho ko ka ki ke se bhi aur ya koi kuch kya bahut thoda sab yeh ye woh wo toh bhai yaar"
  ).split(" "),
);
const AND = new Set([",", "and", "or", "aur", "ya"]);
/** Taken out of a sentence first, with the food they name. */
const NOT_ALLERGIC = [
  /\b(not|never|no longer)( (?!im\b|i\b|am\b)\w+)? (allergic|intolerant)( to( (?!allerg|intoleran)\w+)+)?/g,
  /\b(\w+ (se |ki |ka )?)?(allerg|intoleran)\w* nahin?\b/g,
  /\b(no( \w+)?|(dont|do not) have( an?| any)?( \w+){0,2}) (allerg(y|ies)|intolerances?)\b/g,
];
/** Each stands right before the food to leave out: "no peanuts", "don't add egg", "bina anda ke". */
const LEAVE_OUT = /\b(no|without|avoid|avoiding|exclude|excluding|bina|(dont|do not|cant|cannot) (eat|have|add|put|include|take|tolerate|digest|want))( any| added)?$/;
/** "You don't have paneer?" and "there's no fish" are about the menu, but "make sure there's no egg" isn't. */
const ABOUT_MENU = /\b((you|u|they) (dont|do not) have|(have|there|theres|there (is|are)) no)( any)?$/;
const ASKS_FOR_IT = /\b(sure|ensure|please|pls|plz|should|must)\b/;
/** And these right after it: "egg free", "peanut mat dalna", "ande ke bina". */
const LEFT_OUT = /^(free|ke bina|(mat|nahin?|na) (da+l\w*|de|dena|do|rakh\w*|bhej\w*|kha+\w*|cha+hi?ye|chalega|lena))\b/;

/** With one of these, "no paneer" is about more than taste, so it rules out all dairy (D90). Allergy words are read on their own. */
const NOT_ABOUT_TASTE = /\b(sick|((makes?|made)( \w+){1,2}|feel|felt|get|got|fall|fell|am|was) ill|upsets?|stomach|digest\w*|tolerate|react\w*|rash|vomit\w*|vegan|doctor|bimaa?r|ulti|tabiyat|pet (dard|kharab))\b/i;

/** Every allergen that the words may stand for. "Tree nut" is one, but "peanut butter" two. */
function allergensOfWords(words: string[]) {
  const whole = toAllergens(words.join(" "));
  return whole.length > 0 ? whole : words.flatMap((word, at) => [...toAllergens(word), ...toAllergens(words.slice(at, at + 2).join(" "))]);
}

/**
 * The allergies in a message, and the foods we can check for that it asks to leave out. Asking whether a dish has peanuts isn't one.
 * An allergy that this misses is still kept if the model passes it on; see `chatAllergies`.
 */
export function allergiesIn(message: string): Allergies {
  const { known, unknown } = readMessage(message);
  return { known, unknown };
}

/** Whether the message rules out paneer or cheese by taste, which a search does by name (D90). */
export const rulesOutPaneer = (message: string) => {
  const { noPaneer, known } = readMessage(message);
  return noPaneer && !known.includes("dairy");
};

function readMessage(message: string) {
  let noPaneer = false;
  /** "I'm allergic", without saying to what, or "it makes me sick". */
  let notAboutTaste = NOT_ABOUT_TASTE.test(inLatin(message));
  const known = new Set<Allergen>();
  const unknown = new Set<string>();
  /** Whether the words name an allergen. If not, and it matters, they are something that we can't check. */
  const add = (words: string[], orUnknown: boolean) => {
    const keys = allergensOfWords(words);
    for (const key of keys) known.add(key);
    if (keys.length === 0 && orUnknown) unknown.add(words.join(" "));
    return keys.length > 0 || orUnknown;
  };
  const leaveOut = (words: string[], cant: boolean) => {
    if (!cant && namesToAvoid(words.join(" ")).includes("paneer")) noPaneer = true;
    else for (const key of toAllergens(words.join(" "))) known.add(key);
  };

  let asked: Allergen[] = [];
  const sentences = inLatin(message).normalize("NFKC").toLowerCase().replace(/['’]/g, "").replace(/:/g, " to ").split(/(?<=[.;!?\n])|\b(?:but|lekin|magar)\b/);
  for (const sentence of sentences) {
    const words = sentence.replace(/[^\p{L}\p{M}\p{N},]+/gu, " ").replace(/ +/g, " ").trim();
    const tokens = NOT_ALLERGIC.reduce((text, pattern) => text.replace(pattern, ","), words).match(/[^\s,]+|,/g) ?? [];
    const isFood = (token: string | undefined) => token !== undefined && token !== "," && !NOT_A_FOOD.has(token) && !/^\d/.test(token);
    /** Reads "peanuts, soy and dairy" from `at` on, or back from it. After a comma, a food that we don't know may be a dish. */
    const readList = (at: number, step: 1 | -1, orUnknown: boolean) => {
      let found = false;
      for (let afterComma = false; ; ) {
        const food: string[] = [];
        for (; food.length < 3 && isFood(tokens[at]); at += step) food.push(tokens[at]!);
        if (food.length === 0 || !add(step === 1 ? food : food.reverse(), orUnknown && !afterComma)) return found;
        found = true;
        if (!AND.has(tokens[at] ?? "")) return found;
        afterComma = tokens[at] === ",";
        while (AND.has(tokens[at] ?? "")) at += step;
      }
    };

    tokens.forEach((token, at) => {
      if (/^(allerg|intoleran)/.test(token)) {
        const next = tokens[at + 1] ?? "";
        const hinglish = next === "hai" && tokens.slice(at + 2, at + 7).includes("se"); // "allergy hai kiwi se"
        if ((["to", "of"].includes(next) || hinglish) && readList(at + 2, 1, true)) return;
        if (["is", "are"].includes(next) && readList(at + 2, 1, false)) return;
        let before = at - 1;
        while (["se", "ki", "ka", "bahut", "bhi"].includes(tokens[before] ?? "")) before--;
        // "Allergic people" isn't about the word before it.
        if (readList(before, -1, token !== "allergic" || before < at - 1)) return;
        notAboutTaste = true;
        for (const key of asked) known.add(key); // "Does this have peanuts? I'm allergic."
        return;
      }

      // Only an allergen on its own: in "no egg fried rice", the egg is part of a dish.
      const upToHere = tokens.slice(Math.max(0, at - 4), at + 1).join(" ");
      const aboutMenu = (token === "no" && sentence.trimEnd().endsWith("?")) || (ABOUT_MENU.test(upToHere) && !ASKS_FOR_IT.test(words));
      const leavesOut = LEAVE_OUT.exec(upToHere)?.[0];
      if (leavesOut && !aboutMenu) {
        for (let from = at + (["any", "added"].includes(tokens[at + 1] ?? "") ? 2 : 1); ; from++) {
          const length = [2, 1].find((count) => tokens.slice(from, from + count).every(isFood) && toAllergens(tokens.slice(from, from + count).join(" ")).length > 0);
          if (!length || isFood(tokens[from + length])) break;
          leaveOut(tokens.slice(from, from + length), /^(cant|cannot)\b/.test(leavesOut));
          from += length;
          while (AND.has(tokens[from] ?? "") && AND.has(tokens[from + 1] ?? "")) from++;
          if (!AND.has(tokens[from] ?? "")) break;
        }
      }
      if (LEFT_OUT.test(tokens.slice(at + 1, at + 3).join(" "))) {
        const cant = /\bsak\w+/.test(tokens.slice(at + 2, at + 5).join(" ")); // "nahi kha sakta"
        const two = tokens.slice(Math.max(0, at - 1), at + 1);
        leaveOut(toAllergens(two.join(" ")).length > 0 ? two : [token], cant);
        if (["and", "aur"].includes(tokens[at - 1] ?? "")) leaveOut(tokens.slice(Math.max(0, at - 2), at - 1), cant);
      }
    });
    if (sentence.trimEnd().endsWith("?")) asked = tokens.flatMap(toAllergens);
  }
  if (noPaneer && notAboutTaste) known.add("dairy");
  return { known: [...known].sort(), unknown: [...unknown].sort(), noPaneer, notAboutTaste };
}

/** A word of the model's for something that we can't check, if the user wrote it. Otherwise it is a guess, and core refuses it. */
export function saidUncheckable(messages: string[], word: string) {
  if (toAllergens(word).length > 0 || namesToAvoid(word).length > 0) return false;
  const written = new Set(messages.flatMap((message) => plain(message).split(" ").map(singular)));
  return plain(word).split(" ").every((part) => written.has(singular(part)));
}

/**
 * Everything the user must avoid according to a whole chat (G-CARRY): what they wrote, and what the model passed to a tool, since it
 * may understand what code doesn't. Nothing in a chat takes one back (D51). But when the user only said "no paneer", dairy is the
 * model's exaggeration (D90).
 */
export function chatAllergies(messages: string[], passed: string[]): Allergies {
  const written = messages.map(readMessage);
  // "Butter chicken, no paneer" names butter as part of a dish.
  const otherDairy = messages.some((message) => plain(message).split(" ").some((word) => toAllergens(word).includes("dairy") && !/^(paneer|cheese|butter)$/.test(word)));
  const onlyTaste = written.some(({ noPaneer }) => noPaneer) && !written.some(({ notAboutTaste }) => notAboutTaste) && !otherDairy;
  const understood = passed.flatMap(toAllergens).filter((key) => !(onlyTaste && key === "dairy"));
  const unknown = written.flatMap((allergies) => allergies.unknown);
  for (const word of passed) {
    if (saidUncheckable(messages, word) && !unknown.some((other) => other.includes(singular(plain(word))))) unknown.push(plain(word));
  }
  return { known: [...new Set([...written.flatMap(({ known }) => known), ...understood])].sort(), unknown: [...new Set(unknown)].sort() };
}

/** "300", "₹1,000", "1.5k" or "300-400", of which the last number counts. */
const AMOUNT = /(₹)?\b(?:\d+(?:,\d+)* ?(?:-|to) ?₹?)?(\d+(?:,\d+)*(?:\.\d+)?)( ?k\b)?( ?(?:rupees?|rupa?ye|rs|inr)\b)?/g;
/** Right before an amount, or right after it. */
const LIMIT_BEFORE =
  /\b(under|below|within|(less|cheaper|not more|no more) than|not (over|above)|at most|up ?to|max(imum)?( of)?|(budget|limit)( (is|of|to|now|only|around|about|hai|ka|mera|abhi|sirf|bas))*|spend( only)?|(only have|have only)|(mere|humare) paas( (sirf|bas))?)$/;
const LIMIT_AFTER =
  /^((ke|k) (andar|under|niche|neeche|budget)|se (kam|niche|neeche)|se (zyada|jyada|upar) (nahin?|na|mat)|tak|ka budget|or (less|below|under)|(max(imum)?|budget|at most)(?!( (is|of))? ₹?\d))\b/; // "Sweet Co 111, budget 400" is about 400
/** Beside the limit, these make it a price per dish: "each under 150", "under 150 per plate". */
const EACH = "(each|apiece|har ek|per (dish|plate|item|piece|person|head))";
const EACH_BEFORE = new RegExp(`\\b${EACH}( (one|dish|of (them|these)|should be|is|costing|priced|at))*$`);
const EACH_AFTER = new RegExp(`^(max )?(${EACH}|a (dish|plate|piece))\\b`);
const NOT_MONEY = /^(min|mins|minutes?|hrs?|hours?|baje|am|pm|km|kms|people|persons|log|stars?)\b/;
/** The cheapest dish costs ₹92. A smaller number is money only if the message says so: "max 2 dosas" isn't. */
const LEAST = 90;

/** The limits in a message, in rupees: for the whole order, and for each dish. */
function limitsIn(message: string) {
  const text = inLatin(message).normalize("NFKC").toLowerCase().replace(/['’]/g, "").replace(/(₹|\b(rs|inr)\b\.?) ?(?=\d)|\brs\.?(?=\d)/g, "₹").replace(/[:=]/g, " ").replace(/\s+/g, " ");
  const limits = { total: [] as number[], each: [] as number[] };
  for (const match of text.matchAll(AMOUNT)) {
    const [whole, currency, number, thousand, rupees] = match;
    const before = text.slice(0, match.index).trimEnd();
    const after = text.slice(match.index + whole.length).trimStart();
    const amount = Number(number!.replaceAll(",", "")) * (thousand ? 1000 : 1);
    const said = LIMIT_BEFORE.exec(before);
    const beside = said ? before.slice(0, said.index).trimEnd() : before;
    if (NOT_MONEY.test(after) || (amount < LEAST && !currency && !rupees && !said?.[0].startsWith("budget"))) continue;
    if (EACH_BEFORE.test(beside) || EACH_AFTER.test(after)) limits.each.push(amount);
    else if (said || LIMIT_AFTER.test(after)) limits.total.push(amount);
  }
  return limits;
}

/** The most the user wants to spend on the whole order, if the message says so (D58). Of two, the lower. */
export const limitIn = (message: string) => {
  const { total } = limitsIn(message);
  return total.length > 0 ? Math.min(...total) : undefined;
};

/**
 * The budget for a preview: the newest limit the user wrote `since` their last order in this chat, whatever the model passes. Without
 * one, what the model passed, unless it is a limit that ended with an order or a price per dish (D91).
 */
export function budgetFor({ ordered, since }: { ordered: string[]; since: string[] }, passed?: number) {
  const limit = since.map(limitIn).findLast((amount) => amount !== undefined);
  if (limit !== undefined || passed === undefined) return limit;
  const others = [...ordered.flatMap((message) => limitsIn(message).total), ...[...ordered, ...since].flatMap((message) => limitsIn(message).each)];
  return others.includes(passed) ? undefined : passed;
}
