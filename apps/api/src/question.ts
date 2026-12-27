// The questions that code asks at the end of Genie's turn. Each is saved with the message, so that the next turn knows what a yes
// answers. A question that the model words itself never counts (D86).
import { type Cart, type ChatMessage, type Language, type Reason, type Refusal, type SafeDish, wantsSweets } from "@twiggy/core";

/** A button. Tapping it sends `message`, as if the user had typed it. */
export type Option = { label: string; detail?: string; message: string };

export type Question =
  | { kind: "replace"; dish_id: string; quantity: number; restaurant_id: string; options: Option[] }
  | { kind: "choice"; options: Option[] }
  | { kind: "sweets"; options: Option[] }
  /** Worded by the model (D50). Nothing hangs on the answer. */
  | { kind: "open"; options: Option[] }
  | { kind: "cancel"; options: (Option & { order_id?: string })[] }
  | Consent;

export type Consent = {
  kind: "consent";
  confirmation_id: string;
  total: number;
  /** After this the button is off. The server checks for itself. */
  expires_at: string;
  /** The user's limit for this order, for when the preview has to be made again. */
  budget?: number;
  /** Whether the total is so high that the first yes only brings a second question (D49). */
  needs_acknowledgement: boolean;
  /** This is that second question, and it names the exact total. */
  acknowledged?: boolean;
  options: Option[];
};

/** Core's details of DIFFERENT_RESTAURANT. */
export type Clash = {
  cart: { restaurant: string; cuisine: string; dishes: string };
  dish: { id: string; name: string; price: number; restaurant_id: string; restaurant: string; cuisine: string };
};

/** What Genie's most recent message asked. A turn that failed asked nothing. */
export function lastQuestion(history: ChatMessage[]): Question | undefined {
  const last = history.at(-1);
  if (last?.role !== "assistant") return undefined;
  return (last.parts as { type: string; data?: Question }[]).findLast((part) => part.type === "data-question")?.data;
}

/** Tool calls that code makes, and shows as cards. */
export const CODE_CALL = "code-";

/**
 * What the model reads of the chat. Without the consent question, or it adds one of its own and the user is asked twice, and
 * without the calls that code made, or it tries to make them too.
 */
export const forModel = (history: ChatMessage[]) =>
  history.map((message) => {
    const parts = message.parts as { type: string; data?: Question; toolCallId?: string }[];
    const at = parts.findIndex((part) => part.type === "data-question" && part.data?.kind === "consent");
    return { ...message, parts: parts.filter((part, index) => !part.toolCallId?.startsWith(CODE_CALL) && (at < 1 || (index !== at - 1 && index !== at))) };
  });

/** Messages of a long chat that the model reads (D55). */
const MOST_MESSAGES = 20;
/** What is left of an old result: what was found or done, what it cost, and whether it was safe. */
const KEPT = [
  ...["restaurants", "restaurant", "dishes", "offered", "asked", "lines", "id", "name", "dish_id", "order_id", "quantity", "price", "total", "status"],
  ...["safe_for_you", "blocked_reason", "hint", "error", "code", "message"],
];
/** The end of the chat, from one of the user's messages on. Results from before the latest reply are cut down. */
export function recent(history: ChatMessage[]): ChatMessage[] {
  const start = history.findIndex(({ role }, at) => role === "user" && at >= history.length - MOST_MESSAGES);
  const latest = history.findLastIndex(({ role }) => role === "assistant");
  return history
    .map((message, at) => {
      if (at >= latest) return message;
      const parts = message.parts as { output?: object }[];
      return { ...message, parts: parts.map((part) => (part.output ? { ...part, output: JSON.parse(JSON.stringify(part.output, KEPT)) as object } : part)) };
    })
    .slice(start);
}

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export const consentButton = (language: Language, total?: number): Option[] =>
  language === "English"
    ? [{ label: total ? `Place it for ${rupees(total)}` : "Yes, place it", message: "Yes, place it" }]
    : [{ label: total ? `Haan, ${rupees(total)} ka order karo` : "Haan, order karo", message: "Haan, order kar do" }];

const DIETS = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "" };
/** "Butter Chicken isn't vegetarian." Written by code, since a model may say only that there is none (D135). */
const whyNot = (language: Language, { what, is_dish, diet, allergens, in_profile }: Reason) => {
  const list = allergens.map((key) => key.replaceAll("_", " ")).join(language === "English" ? " and " : " aur ");
  if (language === "English") {
    const contents = list && `has ${list}, which you're ${in_profile ? "allergic to" : "avoiding"}`;
    if (is_dish) return `${what} ${[diet && `isn't ${DIETS[diet]}`, contents].filter(Boolean).join(" and ")}.`;
    if (diet) return `No ${what} dish here is ${DIETS[diet]}.`;
    return contents ? `Every ${what} dish here ${contents}.` : `No ${what} dish here fits your diet and allergies.`;
  }
  const contents = list && `mein ${list} hai, ${in_profile ? "jisse aapko allergy hai" : "jo aap nahi khaate"}`;
  if (is_dish) return `${what} ${[diet && `${DIETS[diet]} nahi hai`, contents].filter(Boolean).join(", aur is")}.`;
  if (diet) return `Yahan ${what} ki koi bhi dish ${DIETS[diet]} nahi hai.`;
  return contents ? `Yahan ${what} ki har dish ${contents}.` : `Yahan ${what} ki koi bhi dish aapki diet aur allergy ke hisaab se nahi hai.`;
};
export const whyRefused = (language: Language, { reasons }: Refusal) => reasons.map((reason) => whyNot(language, reason)).join(" ");

/** A dish to choose, as a button that names it. */
export const dishOption = (language: Language, { name, price, restaurant, eta_min }: { name: string; price: number; restaurant: string; eta_min: number }): Option => ({
  label: name,
  detail: `${rupees(price)} · ${restaurant} · ${eta_min} min`,
  message: language === "English" ? `${name} from ${restaurant}` : `${name} chahiye, ${restaurant} se`,
});

/** After a refusal nothing goes into the cart in its place: the user picks one of the safe dishes, or says what else they'd like. */
export function askInstead(language: Language, refusal: Refusal, instead: SafeDish[]): { text: string; question: Question } {
  const english = language === "English";
  const next = instead.length > 0
    ? english ? "Here's what you can have instead. Which one would you like?" : "Iski jagah aap yeh le sakte hain. Kaunsa chahiye?"
    : english ? "What else would you like?" : "Aur kya chahiye aapko?";
  return {
    text: `${whyRefused(language, refusal)} ${next}`,
    question: instead.length > 0 ? { kind: "choice", options: instead.map((dish) => dishOption(language, dish)) } : { kind: "open", options: [] },
  };
}

export const askAboutSweets = (language: Language): { text: string; question: Question } =>
  language === "English"
    ? {
        text: "You also wanted something sweet. Shall I look for that now?",
        question: { kind: "sweets", options: [{ label: "Yes, please", message: "Yes, please" }, { label: "No, thanks", message: "No, thanks" }] },
      }
    : {
        text: "Aapko kuch meetha bhi chahiye tha. Ab woh dhoondhoon?",
        question: { kind: "sweets", options: [{ label: "Haan", message: "Haan" }, { label: "Nahi", message: "Nahi, bas itna hi" }] },
      };

export type ActiveOrder = Pick<Cart, "lines"> & { order_id: string; restaurant: { name: string }; status: string; total: number; placed_at: string; expected_delivery_at?: string };

/** "2026-12-22T06:30:00Z" is 12:00 PM in India. */
const clockOf = (time: string) => new Date(time).toLocaleTimeString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
export const describeOrder = ({ lines, restaurant, total, status, placed_at }: ActiveOrder) =>
  `${listOf(lines)} from ${restaurant.name}, ${rupees(total)}, placed at ${clockOf(placed_at)}${status === "PLACED" ? "" : `, now ${status.toLowerCase().replaceAll("_", " ")}`}`;
export const arrivalOf = ({ expected_delivery_at }: ActiveOrder) => (expected_delivery_at ? `, arrives by ${clock(expected_delivery_at)}` : "");

/** Code asks this, not the model, because a cancelled order can't be brought back (D87). `orders` are the newest of `count`. */
export function askToCancel(language: Language, orders: ActiveOrder[], count: number, previewed: boolean): { text: string; question: Question } {
  const english = language === "English";
  const one = count === 1;
  const options = orders.map((order, index) => {
    const name = `${listOf(order.lines)} from ${order.restaurant.name}`;
    return {
      order_id: order.order_id,
      label: one ? (english ? "Yes, cancel it" : "Haan, cancel karo") : order.restaurant.name,
      detail: one ? undefined : `${listOf(order.lines)} · ${rupees(order.total)} · ${clockOf(order.placed_at)}`,
      // The number keeps two orders of the same thing apart.
      message: one ? (english ? "Yes, cancel it" : "Haan, cancel kar do") : english ? `Cancel order ${index + 1}: ${name}` : `Order ${index + 1} cancel kar do: ${name}`,
    };
  });
  const keep = english ? (one ? "Keep it" : "Keep them all") : "Rehne do";
  const text = english
    ? (previewed ? "The preview wasn't ordered, so there is nothing to cancel there. " : "") +
      (one ? `Shall I cancel your order of ${describeOrder(orders[0]!)}?` : `You have ${count} orders on their way${count > orders.length ? ", and these are the newest" : ""}. Which one shall I cancel?`)
    : (previewed ? "Preview order nahi hua tha, isliye wahan cancel karne ko kuch nahi hai. " : "") +
      (one
        ? `${orders[0]!.restaurant.name} ka order (${listOf(orders[0]!.lines)}, ${rupees(orders[0]!.total)}) cancel kar doon?`
        : `Aapke ${count} order raaste mein hain${count > orders.length ? ", yeh sabse naye hain" : ""}. Kaunsa cancel karoon?`);
  return { text, question: { kind: "cancel", options: [...options, { label: keep, message: keep }] } };
}

const YES_OR_NO: Record<Language, Option[]> = {
  English: [
    { label: "Yes, empty the cart", message: "Yes" },
    { label: "No, keep it", message: "No, keep my cart" },
  ],
  Hinglish: [
    { label: "Haan, cart khaali karo", message: "Haan" },
    { label: "Nahi, rehne do", message: "Nahi, cart rehne do" },
  ],
};

/** `missing` is a dish the user named that doesn't exist. */
export function askToReplace(language: Language, { cart, dish }: Clash, quantity: number, missing?: string): { text: string; question: Question } {
  const wanted = `${quantity} × ${dish.name} (${rupees(dish.price)})`;
  const twoOrders = (dish.cuisine === "Desserts") !== (cart.cuisine === "Desserts");
  const text = {
    English:
      (missing ? `There's no ${missing}; the closest is ${dish.name}. ` : "") +
      (twoOrders ? "Sweets come only from dessert restaurants, so a main dish and a sweet are two orders. " : "") +
      `Your cart has ${cart.dishes} from ${cart.restaurant}` +
      (twoOrders ? ". You can order that first and this one after it. Or shall I empty" : ", and an order can have only one restaurant. Empty") +
      ` the cart and add ${wanted} from ${dish.restaurant} instead?`,
    Hinglish:
      (missing ? `${missing} nahi hai; sabse milta-julta ${dish.name} hai. ` : "") +
      (twoOrders ? "Meetha sirf dessert restaurants mein milta hai, isliye khana aur meetha do alag orders honge. " : "") +
      `Aapke cart mein ${cart.restaurant} se ${cart.dishes} hai` +
      (twoOrders ? ". Pehle woh order karke yeh baad mein le sakte hain. Ya cart" : ", aur ek order mein ek hi restaurant ho sakta hai. Cart") +
      ` khaali karke ${dish.restaurant} se ${wanted} daal doon?`,
  }[language];
  return { text, question: { kind: "replace", dish_id: dish.id, quantity, restaurant_id: dish.restaurant_id, options: YES_OR_NO[language] } };
}

/** For the model to repeat: in Hinglish it told someone allergic to soy that soy dishes would not be left out. */
export const noted = (language: Language, known: string[]) => {
  const list = known.join(", ").replaceAll("_", " ");
  return language === "English" ? `Noted: I'll leave out everything with ${list} in this chat.` : `Note kar liya: is chat mein ${list} wali koi dish nahi aayegi.`;
};

/** Written by code, because Genie told someone allergic to kiwi that a dish was "completely safe" (G-UNKNOWN). */
export function cantCheck(language: Language, unknown: string[]) {
  if (unknown.length === 0) return undefined;
  const [last, ...others] = [...unknown].reverse() as [string, ...string[]];
  const list = (and: string) => (others.length > 0 ? `${others.reverse().join(", ")} ${and} ${last}` : last);
  const hinglish = `${list("aur")} ki jaanch yahan nahi ho sakti, isliye order se pehle restaurant se pooch lijiye.`;
  return language === "English" ? `I can't check for ${list("or")}, so please ask the restaurant before you order.` : hinglish[0]!.toUpperCase() + hinglish.slice(1);
}

/** In place of a question of the model's that called a dish safe. */
export const plainQuestion = (language: Language, kind: Question["kind"]) =>
  kind === "choice"
    ? { English: "Which one would you like?", Hinglish: "Inmein se kaunsa chahiye?" }[language]
    : { English: "What would you like to eat?", Hinglish: "Aap kya khana chahenge?" }[language];

export const askForConsent = (language: Language, total: number) =>
  language === "English"
    ? `Not ordered yet. Place this order for ${rupees(total)}?`
    : `Abhi order nahi hua hai. ${rupees(total)} ka yeh order kar doon?`;

/** To a plain no. True even if the cart was ordered or emptied on another page since. The model said "I've cancelled the order", with an earlier one on its way (D123). */
export const turnedDown = (language: Language) =>
  language === "English"
    ? "Okay, I won't order that. I haven't changed your cart. Tell me if you'd like something else."
    : "Theek hai, yeh order nahi hoga. Cart mein kuch nahi badla. Kuch aur chahiye to bata dijiye.";

/** The second question, for a total above ₹2,000 or the user's own limit, and why it is asked. */
export const askAgain = (language: Language, total: number, limit = Infinity) =>
  language === "English"
    ? {
        why: `${rupees(total)} is above ${total > limit ? `your limit of ${rupees(limit)}` : "the limit for a single yes"}, so I'm asking once more.`,
        text: `Not ordered yet. Place it for exactly ${rupees(total)}?`,
      }
    : {
        why: `${rupees(total)} ${total > limit ? `aapki ${rupees(limit)} ki` : "ek haan ki"} limit se zyada hai, isliye ek baar aur confirm kar dein.`,
        text: `Abhi order nahi hua hai. Poore ${rupees(total)} ka order kar doon?`,
      };

/** Why a yes brought no order, for the user. Core's own messages tell a model what to do next. */
export function notOrdered(language: Language, { code, details }: { code: string; details?: unknown }) {
  const names = ((details as { blocked?: { name: string }[] } | undefined)?.blocked ?? []).map(({ name }) => name).join(", ");
  const [english, hinglish] = {
    CART_EMPTY: ["Your cart is empty now, so nothing was ordered.", "Aapka cart khaali hai, isliye order nahi hua."],
    CART_BLOCKED: [`${names} can't be ordered for you any more, so nothing was ordered.`, `${names} ab aapke liye order nahi ho sakta, isliye order nahi hua.`],
    CONFIRMATION_USED: ["That was already ordered, so I didn't order it again.", "Yeh pehle hi order ho chuka hai, isliye dobara nahi kiya."],
    ADDRESS_REQUIRED: [
      "There's no delivery address in your profile, so nothing was ordered. Please add one first.",
      "Aapki profile mein address nahi hai, isliye order nahi hua. Pehle address daal dijiye.",
    ],
  }[code] ?? ["I couldn't place the order just now. Ask me for a preview to try again.", "Abhi order nahi ho paya. Dobara koshish ke liye preview maang lijiye."];
  return language === "English" ? english! : hinglish!;
}

/** Before the question, when a yes came too late or the cart is no longer what was previewed. */
export const previewedAgain = (language: Language, { lines, restaurant, address, eta_min }: Previewed) =>
  language === "English"
    ? `That preview is out of date, so I made a new one: ${listOf(lines)} from ${restaurant!.name}, in about ${eta_min} minutes to ${address}.`
    : `Woh preview purana ho gaya tha, isliye naya banaya hai: ${restaurant!.name} se ${listOf(lines)}, lagbhag ${eta_min} minute mein ${address} par.`;

export type Previewed = Pick<Cart, "lines" | "restaurant" | "eta_min"> & { address: string };
export type Placed = Previewed & { total: number; expected_delivery_at: string; simulation_note?: string };

const listOf = (lines: Cart["lines"]) => lines.map((line) => `${line.quantity} × ${line.name}`).join(", ");
/** "2026-12-22T21:05:00+05:30" is 9:05 PM. The time is already India's, so the text is read as it stands. */
const clock = (time: string) => {
  const [hours, minutes] = time.slice(11, 16).split(":") as [string, string];
  return `${Number(hours) % 12 || 12}:${minutes} ${Number(hours) < 12 ? "AM" : "PM"}`;
};

/** Whether the user asked for something sweet since their last order in this chat. */
export function wantedSweets(history: ChatMessage[]) {
  const parts = history.map((message) => message.parts as { toolName?: string; output?: object; text?: string }[]);
  const lastOrder = parts.findLastIndex((of) => of.some((part) => part.toolName === "place_order" && part.output && !("error" in part.output)));
  return history.some(({ role }, index) => index > lastOrder && role === "user" && wantsSweets(parts[index]![0]!.text!));
}

/** The reply after an order is always the same, because the model doesn't write it (D53). */
export const ordered = (language: Language, { lines, restaurant, address, total, expected_delivery_at, simulation_note }: Placed) =>
  (language === "English"
    ? [
        `Order placed! ${listOf(lines)} from ${restaurant!.name}, ${rupees(total)}. It should arrive by ${clock(expected_delivery_at)} at ${address}.`,
        simulation_note,
      ]
    : [
        `Order ho gaya! ${restaurant!.name} se ${listOf(lines)}, ${rupees(total)}. ${clock(expected_delivery_at)} tak ${address} par pahunch jaana chahiye.`,
        simulation_note && "Yeh ek simulation hai, isliye order asli samay se tez chalta hai.",
      ]
  )
    .filter(Boolean)
    .join(" ");
