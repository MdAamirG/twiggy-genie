// The questions that code asks at the end of Genie's turn. Each is saved with the message, so that the next turn knows what a yes
// answers. A question that the model words itself never counts (D86).
import type { ChatMessage, Language } from "@twiggy/core";

/** A button. Tapping it sends `message`, as if the user had typed it. */
export type Option = { label: string; detail?: string; message: string };

export type Question =
  | { kind: "replace"; dish_id: string; quantity: number; restaurant_id: string; options: Option[] }
  | { kind: "choice"; options: Option[] }
  | { kind: "consent"; confirmation_id: string; total: number };

/** Core's details of DIFFERENT_RESTAURANT. */
export type Clash = {
  cart: { restaurant: string; cuisine: string; dishes: string };
  dish: { id: string; name: string; price: number; restaurant_id: string; restaurant: string; cuisine: string };
};

/** What Genie's most recent message asked. After a turn that failed, the latest message is the user's own and nothing was asked. */
export function lastQuestion(history: ChatMessage[]): Question | undefined {
  const last = history.at(-1);
  if (last?.role !== "assistant") return undefined;
  return (last.parts as { type: string; data?: Question }[]).findLast((part) => part.type === "data-question")?.data;
}

/** What the model reads of the chat: without the consent question, or it adds one of its own, and the user is asked twice. */
export const withoutConsent = (history: ChatMessage[]) =>
  history.map((message) => {
    const parts = message.parts as { type: string; data?: Question }[];
    const at = parts.findIndex((part) => part.type === "data-question" && part.data?.kind === "consent");
    return at < 1 ? message : { ...message, parts: parts.filter((_, index) => index !== at - 1 && index !== at) };
  });

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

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

export function askToReplace(language: Language, { cart, dish }: Clash, quantity: number): { text: string; question: Question } {
  const wanted = `${quantity} × ${dish.name} (${rupees(dish.price)})`;
  const twoOrders = (dish.cuisine === "Desserts") !== (cart.cuisine === "Desserts");
  const text = {
    English:
      (twoOrders ? "Sweets come only from dessert restaurants, so a main dish and a sweet are two orders. " : "") +
      `Your cart has ${cart.dishes} from ${cart.restaurant}` +
      (twoOrders ? ". You can order that first and this one after it. Or shall I empty" : ", and an order can have only one restaurant. Empty") +
      ` the cart and add ${wanted} from ${dish.restaurant} instead?`,
    Hinglish:
      (twoOrders ? "Meetha sirf dessert restaurants mein milta hai, isliye khana aur meetha do alag orders honge. " : "") +
      `Aapke cart mein ${cart.restaurant} se ${cart.dishes} hai` +
      (twoOrders ? ". Pehle woh order karke yeh baad mein le sakte hain. Ya cart" : ", aur ek order mein ek hi restaurant ho sakta hai. Cart") +
      ` khaali karke ${dish.restaurant} se ${wanted} daal doon?`,
  }[language];
  return { text, question: { kind: "replace", dish_id: dish.id, quantity, restaurant_id: dish.restaurant_id, options: YES_OR_NO[language] } };
}

export const askForConsent = (language: Language, total: number) =>
  language === "English"
    ? `Not ordered yet. Place this order for ${rupees(total)}?`
    : `Abhi order nahi hua hai. ${rupees(total)} ka yeh order kar doon?`;

/** Until issue 24 lets code place the order. */
export const cantOrderYet = (language: Language) =>
  language === "English"
    ? "Nothing has been ordered: placing orders from this chat is coming soon. Your cart is kept."
    : "Abhi kuch order nahi hua hai: is chat se order karna jaldi aa raha hai. Aapka cart waise hi rakha hai.";
