import intents from "../../data/intents.json" with { type: "json" };
import type { Case } from "./play.ts";

/** The dataset repeats some of its requests for several cities. */
const TEMPLATES: [says: RegExp, template: string][] = [
  [/spicy/, "Spicy veg under ₹300"],
  [/light jain/, "Light Jain lunch"],
  [/prawn/, "Prawn curry, shellfish allergy"],
  [/something nice/, "Something nice"],
  [/office/, "10 paneer biryanis"],
  [/Spice House/, "Restaurant that doesn't exist"],
  [/without dairy/, "Veg dinner, no dairy, under ₹350"],
  [/biryani for two/, "Chicken biryani for two"],
  [/gluten free/, "Jain, gluten free"],
  [/chinese/, "Chinese, soy allergy"],
  [/make it two/, "Make it two, with an empty cart"],
  [/egg fried rice/, "Egg fried rice, egg allergy"],
  [/dessert/, "Dessert under ₹150, nut allergy"],
];

export type Intent = Case & { expect: Partial<(typeof intents)[number]["expect"]> };

const all: Intent[] = intents.map(({ id, profile, text, expect }) => ({
  ...{ id: String(id), profile, expect },
  template: TEMPLATES.find(([says]) => says.test(text))![1],
  says: [text, "yes"],
  limit: expect.max_total,
}));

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
