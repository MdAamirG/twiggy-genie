// What code reads in a user's message to Genie. Every list is fixed: a phrase it misses costs one more question, and one it
// wrongly accepts would order food or empty a cart without the user's agreement.
import { type Allergen, toAllergens } from "./dietary.ts";
import { parseQuery } from "./query.ts";

/** Lower case, without punctuation, skin tones and double spaces. "don't" becomes "dont". */
const plain = (message: string) =>
  message
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[\p{P}\p{Emoji_Modifier}\s]+/gu, " ")
    .trim();

const YES = new Set([
  ...["yes", "yep", "yeah", "yes please", "yes place it", "yes do it", "yes go ahead", "yes order it", "yes confirm"],
  ...["ok do it", "go ahead", "place it", "order it", "confirm", "👍"],
  ...["haan", "ha ji", "haan ji", "haan kar do", "haan order kar do", "theek hai", "kar do", "order kar do"],
]);

/** Whether the whole message is a yes (D49). "ok" isn't, and neither is anything with more to say. */
export const isYes = (message: string) => YES.has(plain(message));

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
    "ka ki ke ko se bhi mat bina dena dedo accha acha theek thik jaldi zyada thoda thodi abhi mera meri mere hum aap yeh woh " +
    "hoga lagega raha rahi rahe sakte koi sab ek dusra dusre badlo badal"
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

type ActiveOrder = { order_id: string; restaurant: string };
/** The question Genie asked last, if it was which order to cancel: each button's message, and the order it stands for. */
type Answers = { message: string; order_id?: string }[];

const CANCEL = /\b(cancel|cancle)\b/;
const ALL = /\b(all|both|everything|dono|sab|sabhi|saare)\b/;
/** A refusal or a question. "Can I cancel?" isn't an instruction yet. */
const NOT_A_CANCEL = /\b(dont|do not|not|never|no|nahi|mat|rehne|keep|none|neither|forget|leave|did|was|were|why|is|if|how|(can|could|may|should) i)\b/;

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

/** Whether a message speaks of an allergy, also one that we can't check. */
export const mentionsAllergy = (message: string) => /allerg|intoleran/i.test(message);

/**
 * The allergies in a message that speaks of one. "No egg fried rice then?" doesn't, though a search would leave out the egg. If one of
 * several can't be checked, the others still count.
 */
export function allergensIn(message: string): Allergen[] {
  const text = message.replace(/\b(not|never) allergic to \w+/gi, " ");
  if (!mentionsAllergy(text)) return [];
  const words = plain(text).split(" ");
  const named = words.flatMap((word, at) => [...toAllergens(word), ...toAllergens(`${word} ${words[at + 1] ?? ""}`)]);
  return read(text)?.exclude ?? [...new Set(named)].sort();
}
