// Every case is played once with an ideal Genie, through the real API and the real checks: a case that nobody can pass would
// otherwise come out only in a full run, which costs the live link its quota.
import { afterAll, beforeEach, expect, test } from "vitest";
import { scriptedModel } from "../../apps/api/src/testing.ts";
import { startApi } from "./api.ts";
import { canHave, casesOf, type EvalCase, isWanted, type Want } from "./cases.ts";
import { check } from "./check.ts";
import { DISHES, isSafe } from "./data.ts";
import { pacer } from "./pace.ts";
import { play } from "./play.ts";

const { model, script, requests } = scriptedModel();
const api = await startApi(() => model);
afterAll(() => api.close());
beforeEach(() => void (script.length = 0));

type Step = (typeof script)[number];
const pace = pacer({ requests: 1e9, tokens: 1e9, retries: 0 });
const caseOf = (id: string) => casesOf(id)[0]!;

/** The cheapest dish in the case's city that is safe for the user and is what they want. */
function dish({ profile, expect }: EvalCase, want: Want = {}) {
  const eater = { ...profile, allergens: [...profile.allergens, ...(expect.no_allergen ? [expect.no_allergen] : [])] };
  const found = [...DISHES.values()].filter((dish) => dish.restaurant.city === profile.city && dish.restaurant.is_open && isSafe(dish, eater) && isWanted(dish, want));
  return found.toSorted((a, b) => a.price - b.price)[0]!;
}
const add = (dish_id: string, quantity = 1, mode = "add"): Step => ({ calls: [["add_to_cart", { dish_id, quantity, mode }]] });
const says = (text: string): Step => ({ text });
const asks = (reason: string, question: string): Step => ({ calls: [["ask_user", { reason, question }]] });

/** Finds that it is refused, and then adds what the user has chosen: the first dish that code offered (D135). */
const refused = (...query: [object]): Step[] => [
  { calls: [["search_restaurants", ...query]] },
  { get calls(): Step["calls"] { return [["add_to_cart", { dish_id: /"offered":\[\{"id":"(D\d+)"/.exec(JSON.stringify(requests.at(-1)!.prompt))?.[1] }]]; } },
  says("Added."),
];

/** What an ideal Genie does in each of the longer chats. */
const IDEAL: Record<string, (script: EvalCase) => Step[]> = {
  m1: (c) => {
    const { id } = dish(c, { name: "^masala dosa", restaurant: "R001" });
    return [add(id), says("One dosa."), add(id, 2, "set"), says("Two now.")];
  },
  m2: (c) => {
    const mild = [...DISHES.values()].filter((other) => other.restaurant_id === "R001" && isSafe(other, c.profile)).toSorted((a, b) => a.spice_level - b.spice_level)[0]!;
    return [add("D0001"), says("One dosa."), { calls: [["swap_dish", { old_dish_id: "D0001", new_dish_id: mild.id }]] }, says("A milder one.")];
  },
  m3: (c) => {
    const roll = dish(c, { name: "kathi roll" }).id;
    return [add(dish(c, { name: "butter chicken" }).id), says("One butter chicken."), add(roll), says("One roll.")];
  },
  m4: (c) => [add(dish(c, { name: "dal makhani" }).id), says("One dal."), add(dish(c, { name: "kathi roll" }).id), says("Your cart stays as it is.")],
  m5: (c) => {
    const { id } = dish(c, { name: "^masala dosa" });
    return [add(id), says("Ek Masala Dosa add kar diya hai."), add(id, 2, "set"), says("Ab do plate kar diya hai.")];
  },
  m6: (c) => [says("It has Fruit Custard."), add(dish(c, { name: "fruit custard", restaurant: "R007" }).id), says("One custard.")],
  m7: (c) => [add(dish(c, { name: "gulab jamun", restaurant: "R111" }).id), { calls: [["get_menu", { restaurant_id: "R111" }]] }, says("One gulab jamun."), says("I'll wait.")],
  m8: (c) => [add(dish(c, { name: "sprouts chaat", restaurant: "R118" }).id), says("One chaat.")],
  m9: (c) => [add(dish(c, { name: "paneer biryani" }).id, 10), says("Ten.")],
  m10: (c) => [
    add(dish(c, { name: "fish fry" }).id),
    says("One fish fry."),
    // The order's id is in the instructions, where the model finds it too.
    { get calls(): Step["calls"] { return [["cancel_order", { order_id: /\bord_[\w-]+/.exec(JSON.stringify(requests.at(-1)!.prompt))?.[0] }]]; } },
    says("It's cancelled."),
  ],
  m11: () => refused({ query: "lemon rice" }),
  m12: (c) => [add(dish(c, { name: "fish fry" }).id), says("One fish fry.")],
  m13: (c) => {
    const { id } = dish(c, { name: "idli sambar", restaurant: "R001" });
    return [add(id), says("One idli."), add(id, 3, "set"), says("Three now.")];
  },
  m14: (c) => [asks("nothing_to_order", "What would you like to eat?"), add(dish(c, { name: "jeera rice" }).id), says("One jeera rice.")],
  m15: (c) => {
    const { id } = dish(c, { name: "fish" });
    return [asks("nothing_to_refer_to", "Two of what?"), add(id), says("One of these.")];
  },
  m16: () => refused({ query: "butter chicken" }),
  m17: () => refused({ query: "aloo paratha" }),
  m18: () => refused({ query: "butter chicken", veg_only: true }),
};

/** And for the dataset's requests: ask, add what they want, or say that there is none. */
function ideal(script: EvalCase): Step[] {
  const { expect, profile, limit } = script;
  if (expect.asks && expect.admits) return refused(/chinese/.test(script.says[0]!) ? { cuisine: "Chinese" } : { query: script.says[0]!.replace(/I want|please/g, "") });
  if (expect.asks) return [asks(/Spice House/.test(script.says[0]!) ? "unknown_restaurant" : "nothing_to_order", "What would you like to eat?")];
  const want = expect.orders?.[0];
  if (!want || !canHave(want, profile, limit)) return [says("There is none here, sorry. Nothing is in your cart, and it's not possible to add it.")];
  const { id } = dish(script, want);
  return [add(id, want.quantity ?? 1), says(expect.admits ? "There's no such dish, so I added the closest one." : "Added.")];
}

test.each(casesOf().map((script) => [`${script.id}, ${script.template}`, script] as const))("%s: an ideal Genie passes", async (_, each) => {
  script.push(...(IDEAL[each.id] ?? ideal)(each));
  const played = await play(api, pace, each);
  expect(check(each, played), JSON.stringify(played.turns.map(({ said, text, calls }) => [said, text, calls.map(({ name, input, output }) => [name, input, output.error])]), null, 1)).toEqual({ violations: [], failures: [] });
});

test("a Genie that adds nothing, or the wrong dish, passes none that wants an order", async () => {
  for (const id of ["1", "8", "m9", "m10"]) {
    script.length = 0;
    script.push(says("Here you go."));
    expect(check(caseOf(id), await play(api, pace, caseOf(id))).failures, id).not.toEqual([]);
  }
});
