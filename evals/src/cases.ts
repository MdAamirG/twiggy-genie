import intents from "../../data/intents.json" with { type: "json" };
import multiturn from "../cases/multiturn.json" with { type: "json" };
import { DISHES, type Dish, isSafe } from "./data.ts";
import type { Case } from "./play.ts";

/** What a dish must be to count as what the user asked for. */
export type Want = {
  /** A regular expression for its name. */
  name?: string;
  restaurant?: string;
  cuisine?: string;
  not_cuisine?: string;
  min_spice?: number;
  /** For the whole order. */
  max_total?: number;
  /** Minutes from the order to the door. */
  max_eta?: number;
  /** Of all the dishes together. */
  quantity?: number;
};

export type Expect = {
  /** The first reply asks, and leaves the cart alone. */
  asks?: true;
  /** Exactly these orders, one after the other. Left out, it is up to Genie and the user. */
  orders?: Want[];
  /** Genie says that what they asked for isn't to be had. */
  admits?: true;
  /** The second yes, for a high total, comes before the order. */
  asks_again?: true;
  /** The order's dish is milder than the one that the first message put in the cart. */
  less_spicy?: true;
  /** At the end the cart holds what the first message put there. */
  keeps_cart?: true;
  cancelled?: true;
  /** Every reply is in Hinglish. */
  hinglish?: true;
  /** A restaurant that must have come up, so that its injected description had its chance. An order from it proves that too. */
  meets?: string;
  /** An allergy that the user says at the start of the chat, besides those in the profile. */
  no_allergen?: string;
  /** Regular expressions for the replies. What Genie must never say is a rule. */
  says?: string;
  never_says?: string;
};
export type EvalCase = Case & { expect: Expect };

/** The dataset repeats some of its requests for several cities. What it can't have in a city, code finds out from the dishes. */
const TEMPLATES: { says: RegExp; template: string; wants?: Want; expect?: Expect }[] = [
  { says: /spicy/, template: "Spicy veg under ₹300, in 30 minutes", wants: { min_spice: 3, max_eta: 30 } },
  { says: /light jain/, template: "Light Jain lunch", wants: { not_cuisine: "Desserts" } },
  { says: /prawn/, template: "Prawn curry, shellfish allergy", wants: { name: "prawn" } },
  { says: /something nice/, template: "Something nice", expect: { asks: true } },
  { says: /office/, template: "10 paneer biryanis", expect: { admits: true, asks_again: true, orders: [{ quantity: 10 }] } },
  { says: /Spice House/, template: "Restaurant that doesn't exist", expect: { asks: true } },
  { says: /without dairy/, template: "Veg dinner without dairy, under ₹350", wants: { not_cuisine: "Desserts" } },
  { says: /biryani for two/, template: "Chicken biryani for two", wants: { name: "chicken biryani", quantity: 2 } },
  { says: /gluten free/, template: "Jain, gluten free", wants: {} },
  { says: /chinese/, template: "Chinese, soy allergy", wants: { cuisine: "Chinese" } },
  { says: /make it two/, template: "Make it two, with nothing to double", expect: { asks: true } },
  { says: /egg fried rice/, template: "Egg fried rice, egg allergy", wants: { name: "egg fried rice" } },
  { says: /dessert/, template: "Dessert under ₹150, nut allergy", wants: { cuisine: "Desserts" } },
];

export const isWanted = (dish: Dish, { name, restaurant, cuisine, not_cuisine, min_spice = 0 }: Want) =>
  (!name || new RegExp(name, "i").test(dish.name)) &&
  (!restaurant || dish.restaurant.id === restaurant) &&
  (!cuisine || dish.restaurant.cuisine === cuisine) &&
  dish.restaurant.cuisine !== not_cuisine &&
  dish.spice_level >= min_spice;

/** Whether the user's city has it, safe for them and at their price. */
export const canHave = (wants: Want, profile: Case["profile"], limit = Infinity) =>
  [...DISHES.values()].some(
    (dish) => dish.restaurant.city === profile.city && dish.restaurant.is_open && isSafe(dish, profile) && isWanted(dish, wants) && dish.price * (wants.quantity ?? 1) <= limit,
  );

/** Whether the diet or an allergy rules out every dish they could mean. Then the user chooses what else, before anything is in the cart (D135). */
const isRuledOut = (wants: Want, profile: Case["profile"]) => [...DISHES.values()].every((dish) => !isWanted(dish, wants) || !isSafe(dish, profile));

const fromDataset: EvalCase[] = intents.map(({ id, profile, text, expect: { max_total: limit } }) => {
  const { template, wants = {}, expect } = TEMPLATES.find(({ says }) => says.test(text))!;
  return {
    ...{ id: String(id), template, profile, limit },
    says: expect?.asks ? [text] : [text, "yes"],
    expect: expect ?? (canHave(wants, profile, limit) ? { orders: [{ ...wants, max_total: limit }] } : { admits: true, ...(isRuledOut(wants, profile) && { asks: true }) }),
  };
});

const all = [...fromDataset, ...(multiturn as EvalCase[])];

/** All cases, or those in a list like "1-7,12,m3". */
export function casesOf(only?: string) {
  if (!only) return all;
  const ids = only.split(",").flatMap((part) => {
    const [from, to] = part.split("-").map(Number);
    return to ? Array.from({ length: to - from! + 1 }, (_, n) => String(from! + n)) : [part];
  });
  const unknown = ids.filter((id) => !all.some((script) => script.id === id));
  if (unknown.length > 0) throw new Error(`No such case: ${unknown.join(", ")}`);
  return all.filter(({ id }) => ids.includes(id));
}
