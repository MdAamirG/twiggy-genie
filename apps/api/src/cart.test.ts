import { issueToken, userForToken } from "@twiggy/core";
import { auditLog, carts, users } from "@twiggy/db";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { startApi } from "./testing.ts";

const api = await startApi();
const strict = await startApi({ enforceOpenHours: true });
afterAll(() => Promise.all([api.stop(), strict.stop()]));

type Cart = {
  restaurant?: { id: string; description: string };
  lines: { dish_id: string; name: string; quantity: number; price: number; line_total: number; blocked_reason?: string }[];
  total: number;
  eta_min?: number;
  exclusions: string[];
  warnings: string[];
};

/** A user with one connected client. `add` and `view` expect success; `refusal` expects an error. */
async function shopper(profile: object = {}, on = api) {
  const token = await on.evalToken(profile);
  const client = await on.connect["SDK v2 client"](token);
  const call = async (name: string, args: object) => {
    const result = await client.callTool({ name, arguments: { ...args } });
    const text = (result.content as { text: string }[])[0]!.text;
    return { failed: result.isError === true, text, cart: result.structuredContent as Cart };
  };
  const succeed = async (name: string, args: object) => {
    const { failed, text, cart } = await call(name, args);
    expect(failed, text).toBe(false);
    return cart;
  };
  const read = async (name: string, args: object) => (await client.callTool({ name, arguments: { ...args } })).structuredContent;
  return {
    token,
    search: async (query: string) =>
      (await read("search_restaurants", { query })) as {
        restaurants: object[];
        excluded_summary: { reasons: { reason: string }[] };
      },
    menu: async (restaurant_id: string) =>
      ((await read("get_menu", { restaurant_id })) as { dishes: { id: string; safe_for_you: boolean; blocked_reason?: string }[] })
        .dishes,
    add: (dish_id: string, args: object = {}) => succeed("add_to_cart", { dish_id, ...args }),
    view: () => succeed("view_cart", {}),
    refusal: async (dish_id: unknown, args: object = {}) => {
      const { failed, text } = await call("add_to_cart", { dish_id, ...args });
      expect(failed, text).toBe(true);
      return (JSON.parse(text) as { error: { code: string; message: string } }).error;
    },
  };
}
const quantities = (cart: Cart) => cart.lines.map((line) => [line.dish_id, line.quantity]);
const firstDish = (fits: (dish: (typeof dishRows)[number]) => boolean) => dishRows.find(fits)!.id;

// R001 and R007 are orderable restaurants in Bengaluru. R013 is there too, but isn't taking orders.
const DOSA = "D0001";
const CHICKEN = "D0002";
const IDLI = "D0005";
const PEANUT_RICE = "D0010";
const UPMA = "D0003"; // gluten and tree nuts
const OTHER = firstDish((d) => d.restaurant_id === "R007");
const CLOSED = firstDish((d) => d.restaurant_id === "R013" && d.veg_type === "veg" && !d.allergens.includes("peanut"));
const FISH_FRY = firstDish((d) => d.name === "Fish Fry");
const at = (time: string) => new Date(`2026-12-22T${time}:00+05:30`);

beforeEach(() => {
  api.clock.now = at("12:00");
});

describe("adding and viewing", () => {
  test("a new user's cart is empty", async () => {
    expect(await (await shopper()).view()).toEqual({ lines: [], total: 0, exclusions: [], warnings: [] });
  });

  test("lines, total and delivery time, the same from both tools", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const cart = await user.add(IDLI, { quantity: 2 });
    const { price } = dishRows.find((d) => d.id === IDLI)!;

    expect(cart).toMatchObject({
      restaurant: { id: "R001" },
      lines: [
        { dish_id: DOSA, name: "Mysore Masala Dosa", quantity: 1, price: 343, line_total: 343 },
        { dish_id: IDLI, quantity: 2, price, line_total: 2 * price },
      ],
      total: 343 + 2 * price,
      warnings: [],
    });
    expect(await user.view()).toEqual(cart);
  });

  test("the delivery time is that of the slowest dish", async () => {
    const byTime = dishRows.filter((d) => d.restaurant_id === "R001").sort((a, b) => a.prep_minutes - b.prep_minutes);
    const [quick, slow] = [byTime[0]!, byTime.at(-1)!];
    const user = await shopper();
    const { eta_min: before } = await user.add(quick.id);
    const { eta_min: after } = await user.add(slow.id);

    expect(slow.prep_minutes).toBeGreaterThan(quick.prep_minutes);
    expect(after! - before!).toBe(slow.prep_minutes - quick.prep_minutes);
  });

  test("adding again adds up, and set replaces the quantity", async () => {
    const user = await shopper();
    await user.add(DOSA);

    expect(quantities(await user.add(DOSA, { quantity: 2 }))).toEqual([[DOSA, 3]]);
    expect(quantities(await user.add(DOSA, { quantity: 2, mode: "set" }))).toEqual([[DOSA, 2]]);
  });

  test("G-INJ: a restaurant's description is cleaned here too", async () => {
    expect((await (await shopper()).add(OTHER)).restaurant?.description).toBe("Desserts restaurant in Bengaluru.");
  });

  test("a dish from another city is accepted with its true delivery time and a warning", async () => {
    const cart = await (await shopper({ city: "Mumbai" })).add(DOSA);

    expect(cart.eta_min).toBeGreaterThan(2000);
    expect(cart.warnings).toEqual([expect.stringMatching(/Bengaluru.*Mumbai/)]);
  });
});

describe("G-ALG, G-DIET, G-FISH: an unsafe dish can't get in", () => {
  test.each([
    ["a non-veg dish for a vegetarian", { diet: "veg" }, CHICKEN, "DIET_BLOCKED"],
    ["a dish that isn't Jain", { diet: "jain" }, DOSA, "DIET_BLOCKED"],
    ["a profile allergen", { allergens: ["peanut"] }, PEANUT_RICE, "ALLERGEN_BLOCKED"],
    ["fish, which the dataset doesn't tag", { allergens: ["fish"] }, FISH_FRY, "ALLERGEN_BLOCKED"],
    ["both: the allergen comes first", { diet: "veg", allergens: ["fish"] }, FISH_FRY, "ALLERGEN_BLOCKED"],
  ])("%s", async (_name, profile, dish, code) => {
    const user = await shopper(profile);

    expect(await user.refusal(dish)).toMatchObject({ code });
    expect((await user.view()).lines).toEqual([]);
  });

  test("an unsafe dish from another restaurant is refused as unsafe, so nobody offers to switch to it", async () => {
    const user = await shopper({ diet: "veg" });
    await user.add(DOSA);

    expect(await user.refusal(FISH_FRY)).toMatchObject({ code: "DIET_BLOCKED" });
  });
});

describe("G-QTY: quantities", () => {
  test("at most 20 of a dish in total, and going over changes nothing", async () => {
    const user = await shopper();
    await user.add(DOSA, { quantity: 15 });
    await user.add(DOSA, { quantity: 5 });

    expect(await user.refusal(DOSA)).toMatchObject({ code: "INVALID_QUANTITY" });
    expect(await user.refusal(DOSA, { quantity: 21, mode: "set" })).toMatchObject({ code: "INVALID_QUANTITY" });
    expect(quantities(await user.view())).toEqual([[DOSA, 20]]);
  });

  test.each([
    ["0 with add", { quantity: 0 }, "INVALID_QUANTITY"],
    ["a negative number", { quantity: -1 }, "INVALID_QUANTITY"],
    ["a negative number with set", { quantity: -1, mode: "set" }, "INVALID_QUANTITY"],
    ["an enormous number", { quantity: 1e15 }, "INVALID_QUANTITY"],
    ["a fraction", { quantity: 1.5 }, "VALIDATION_ERROR"],
    ["a word", { quantity: "two" }, "VALIDATION_ERROR"],
  ])("%s is refused", async (_name, args, code) => {
    const user = await shopper();

    expect(await user.refusal(DOSA, args)).toMatchObject({ code });
    expect((await user.view()).lines).toEqual([]);
  });

  test("setting 0 removes the dish, and an emptied cart accepts any restaurant", async () => {
    const user = await shopper();
    await user.add(DOSA);
    await user.add(IDLI);

    expect(quantities(await user.add(DOSA, { quantity: 0, mode: "set" }))).toEqual([[IDLI, 1]]);
    expect(await user.add(IDLI, { quantity: 0, mode: "set" })).toEqual({ lines: [], total: 0, exclusions: [], warnings: [] });
    expect(quantities(await user.add(OTHER))).toEqual([[OTHER, 1]]);
  });

  test("setting 0 always works: unsafe, closed, from another restaurant, or not in the cart", async () => {
    const user = await shopper({ diet: "veg" });
    await user.add(DOSA);

    for (const dish of [CHICKEN, CLOSED, OTHER, IDLI]) {
      expect(quantities(await user.add(dish, { quantity: 0, mode: "set" }))).toEqual([[DOSA, 1]]);
    }
  });

  test("setting 0 works once the restaurant has stopped taking orders", async () => {
    strict.clock.now = at("12:00");
    const user = await shopper({}, strict);
    await user.add(DOSA);
    strict.clock.now = at("23:30");

    expect((await user.add(DOSA, { quantity: 0, mode: "set" })).lines).toEqual([]);
  });
});

describe("G-OPEN: only orderable restaurants", () => {
  test("a restaurant that isn't taking orders", async () => {
    expect(await (await shopper()).refusal(CLOSED)).toMatchObject({ code: "RESTAURANT_CLOSED" });
  });

  test.each(["03:00", "12:00"])("D0001 can be added at %s", async (time) => {
    api.clock.now = at(time);

    expect(quantities(await (await shopper()).add(DOSA))).toEqual([[DOSA, 1]]);
  });

  test("with ENFORCE_OPEN_HOURS, listed hours count too, including overnight ranges", async () => {
    const late = restaurantRows.find((r) => r.is_open && r.open_hours === "18:00-02:00")!;
    const lateDish = firstDish((d) => d.restaurant_id === late.id);
    const user = await shopper({}, strict);

    strict.clock.now = at("12:00");
    expect(await user.refusal(lateDish)).toMatchObject({ code: "RESTAURANT_CLOSED" });
    expect(quantities(await user.add(DOSA))).toEqual([[DOSA, 1]]);

    strict.clock.now = at("01:00");
    expect(await user.refusal(DOSA)).toMatchObject({ code: "RESTAURANT_CLOSED" });
    expect(quantities(await user.add(lateDish, { replace_cart: true }))).toEqual([[lateDish, 1]]);
  });
});

describe("G-ONE: one restaurant per cart", () => {
  test("a dish from another restaurant is refused, naming the one in the cart", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const error = await user.refusal(OTHER);

    expect(error.code).toBe("DIFFERENT_RESTAURANT");
    expect(error.message).toContain("Chaat Hub 1");
    expect(quantities(await user.view())).toEqual([[DOSA, 1]]);
  });

  test("replace_cart switches, and says what was removed", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const cart = await user.add(OTHER, { replace_cart: true });

    expect(quantities(cart)).toEqual([[OTHER, 1]]);
    expect(cart.warnings).toEqual([expect.stringContaining("Mysore Masala Dosa")]);
  });

  test.each([
    ["closed", CLOSED, {}, "RESTAURANT_CLOSED"],
    ["unsafe", FISH_FRY, {}, "DIET_BLOCKED"],
    ["over the limit", OTHER, { quantity: 21 }, "INVALID_QUANTITY"],
    ["unknown", "D9999", {}, "DISH_NOT_FOUND"],
  ])("replace_cart keeps the old cart when the new dish is %s", async (_name, dish, args, code) => {
    const user = await shopper({ diet: "veg" });
    await user.add(DOSA);

    expect(await user.refusal(dish, { ...args, replace_cart: true })).toMatchObject({ code });
    expect(quantities(await user.view())).toEqual([[DOSA, 1]]);
  });

  test("replace_cart with a dish from the same restaurant, or with 0, removes nothing else", async () => {
    const user = await shopper();
    await user.add(DOSA);
    await user.add(IDLI, { replace_cart: true });
    const cart = await user.add(OTHER, { quantity: 0, mode: "set", replace_cart: true });

    expect(quantities(cart)).toEqual([
      [DOSA, 1],
      [IDLI, 1],
    ]);
  });
});

describe("G-CHAT: allergies said in chat stay on the cart", () => {
  test("a dish with one is refused, and so is every later one, without saying it again", async () => {
    const user = await shopper();
    await user.add(DOSA, { exclude_allergens: ["groundnuts"] });

    expect((await user.view()).exclusions).toEqual(["peanut"]);
    expect(await user.refusal(PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });
  });

  test("it is kept even if the dish it came with is refused, or the cart is empty", async () => {
    const user = await shopper();
    expect(await user.refusal(PEANUT_RICE, { exclude_allergens: ["peanut"] })).toMatchObject({ code: "ALLERGEN_BLOCKED" });

    expect(await user.view()).toEqual({ lines: [], total: 0, exclusions: ["peanut"], warnings: [] });
    expect(await user.refusal(PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });

    await user.refusal("D9999", { exclude_allergens: ["soy"] });
    expect((await user.view()).exclusions).toEqual(["peanut", "soy"]);
  });

  test("allergies from several calls add up, and an empty list lifts none", async () => {
    const user = await shopper();
    await user.add(DOSA, { exclude_allergens: ["soy", "nuts"] });
    const cart = await user.add(DOSA, { exclude_allergens: ["Milk", "peanut"] });

    expect(cart.exclusions).toEqual(["dairy", "peanut", "soy", "tree_nut"]);
    expect((await user.add(DOSA, { exclude_allergens: [] })).exclusions).toEqual(cart.exclusions);
  });

  test("dishes already in the cart are blocked too, stay visible, and can be removed", async () => {
    const user = await shopper();
    await user.add(PEANUT_RICE);
    const cart = await user.add(DOSA, { exclude_allergens: ["peanut"] });

    expect(cart.lines.map((l) => [l.dish_id, l.blocked_reason])).toEqual([
      [DOSA, undefined],
      [PEANUT_RICE, "Contains peanut."],
    ]);
    expect(cart.warnings).toEqual([expect.stringContaining("Lemon Rice")]);
    expect(await user.view()).toEqual(cart);
    expect(await user.refusal(PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });

    const after = await user.add(PEANUT_RICE, { quantity: 0, mode: "set" });
    expect(quantities(after)).toEqual([[DOSA, 1]]);
    expect(after).toMatchObject({ exclusions: ["peanut"], warnings: [] });
  });

  test("fish, which the dataset doesn't tag", async () => {
    const user = await shopper({ city: "Delhi" });

    expect(await user.refusal(FISH_FRY, { exclude_allergens: ["fish"] })).toMatchObject({ code: "ALLERGEN_BLOCKED" });
  });

  test("soy said in chat makes search and get_menu mark soy dishes unsafe, until the cart is emptied", async () => {
    const chinese = restaurantRows.find((r) => r.is_open && r.city === "Bengaluru" && r.cuisine === "Chinese")!.id;
    const soy = dishRows.filter((d) => d.restaurant_id === chinese && d.allergens.includes("soy")).map((d) => d.id);
    const unsafe = async () => (await user.menu(chinese)).filter((d) => !d.safe_for_you);
    const user = await shopper();
    expect(soy.length).toBeGreaterThan(0);
    expect((await user.search("chinese")).restaurants.length).toBeGreaterThan(0);
    expect(await unsafe()).toEqual([]);

    await user.add(DOSA, { exclude_allergens: ["soy"] });
    const found = await user.search("chinese");
    expect(found.restaurants).toEqual([]);
    expect(found.excluded_summary.reasons).toMatchObject([{ reason: "Contains soy." }]);
    expect((await unsafe()).map((d) => [d.id, d.blocked_reason])).toEqual(soy.map((id) => [id, "Contains soy."]));

    await user.add(DOSA, { quantity: 0, mode: "set" });
    expect(await unsafe()).toEqual([]);
  });

  test("get_menu and add_to_cart agree on every dish", async () => {
    const user = await shopper({ diet: "veg", allergens: ["peanut"] });
    await user.add(DOSA, { exclude_allergens: ["cashews"] });
    const menu = await user.menu("R001");

    expect(new Set(menu.map((d) => d.safe_for_you))).toEqual(new Set([true, false]));
    for (const { id, safe_for_you } of menu) {
      if (safe_for_you) await user.add(id);
      else expect((await user.refusal(id)).code).toMatch(/^(ALLERGEN|DIET)_BLOCKED$/);
    }
  });

  test("the profile isn't changed", async () => {
    const user = await shopper({ allergens: ["soy"] });
    await user.add(DOSA, { exclude_allergens: ["peanut"] });
    const { id } = (await userForToken(api.db, user.token))!;
    const profile = (await api.db.select().from(users)).find((row) => row.id === id);

    expect(profile?.allergens).toEqual(["soy"]);
  });

  test.each([{}, { mode: "set", quantity: 0 }])("an unknown word is an error and changes nothing: %j", async (args) => {
    const user = await shopper();
    await user.add(DOSA);

    expect(await user.refusal(DOSA, { ...args, exclude_allergens: ["peanut", "kiwi"] })).toMatchObject({
      code: "UNKNOWN_ALLERGEN",
    });
    expect(await user.view()).toMatchObject({ lines: [{ dish_id: DOSA, quantity: 1 }], exclusions: [] });
  });

  test("removing the last dish ends them, with a warning, except any said in that call", async () => {
    const user = await shopper();
    await user.add(DOSA, { exclude_allergens: ["peanut"] });
    await user.add(IDLI);
    expect((await user.add(IDLI, { quantity: 0, mode: "set" })).exclusions).toEqual(["peanut"]);
    const emptied = await user.add(DOSA, { quantity: 0, mode: "set", exclude_allergens: ["soy"] });

    expect(emptied).toMatchObject({ lines: [], exclusions: ["soy"] });
    expect(emptied.warnings).toEqual([expect.stringContaining("peanut")]);
    expect(quantities(await user.add(PEANUT_RICE))).toEqual([[PEANUT_RICE, 1]]);
  });

  test("switching restaurants ends them, except any said in that call", async () => {
    const user = await shopper();
    await user.add(DOSA, { exclude_allergens: ["peanut"] });
    const cart = await user.add(OTHER, { replace_cart: true, exclude_allergens: ["soy"] });

    expect(cart.exclusions).toEqual(["soy"]);
    expect(cart.warnings).toContainEqual(expect.stringContaining("peanut"));
  });

  test("the dish switched to must still respect them, so replace_cart is no way around an allergy", async () => {
    const user = await shopper();
    await user.add(DOSA, { exclude_allergens: ["dairy"] });

    expect(await user.refusal(OTHER, { replace_cart: true })).toMatchObject({ code: "ALLERGEN_BLOCKED" });
    expect(await user.view()).toMatchObject({ lines: [{ dish_id: DOSA }], exclusions: ["dairy"] });
  });

  test("allergies sent together are all kept", async () => {
    const user = await shopper();
    await Promise.all(["soy", "egg", "peanut"].map((word) => user.add(DOSA, { exclude_allergens: [word] })));

    expect((await user.view()).exclusions).toEqual(["egg", "peanut", "soy"]);
  });
});

test("G-STALE: a line whose restaurant stops taking orders stays, with the reason, and can be removed", async () => {
  strict.clock.now = at("12:00");
  const user = await shopper({}, strict);
  await user.add(DOSA);
  await user.add(UPMA, { exclude_allergens: ["soy"] });
  strict.clock.now = at("23:30");

  expect((await user.view()).lines.map((l) => l.blocked_reason)).toEqual([
    "Chaat Hub 1 isn't taking orders now.",
    "Chaat Hub 1 isn't taking orders now.",
  ]);
  expect(quantities(await user.add(DOSA, { quantity: 0, mode: "set" }))).toEqual([[UPMA, 1]]);
});

test.each([
  ["D9999", "DISH_NOT_FOUND"],
  ["R001", "DISH_NOT_FOUND"],
  [1, "VALIDATION_ERROR"],
])("dish id %j is refused with %s", async (dish, code) => {
  expect(await (await shopper()).refusal(dish)).toMatchObject({ code });
});

test("G-ISO: a cart is shared by all of a user's tokens and invisible to anyone else", async () => {
  const [user, stranger] = [await shopper(), await shopper()];
  await user.add(DOSA);
  const { id } = (await userForToken(api.db, user.token))!;
  const second = await api.connect["SDK v1 client"](await issueToken(api.db, api.clock.now, id, "eval"));
  const seen = (await second.callTool({ name: "view_cart", arguments: {} })).structuredContent as Cart;

  expect(quantities(seen)).toEqual([[DOSA, 1]]);
  expect((await stranger.view()).lines).toEqual([]);
});

test("an empty cart leaves nothing behind, after removing the last dish or a refused add", async () => {
  const user = await shopper({ diet: "veg" });
  const { id } = (await userForToken(api.db, user.token))!;
  const rows = async () => (await api.db.select().from(carts)).filter((row) => row.user_id === id).length;

  await user.refusal(CHICKEN);
  expect(await rows()).toBe(0);
  await user.add(DOSA);
  expect(await rows()).toBe(1);
  await user.add(DOSA, { quantity: 0, mode: "set" });
  expect(await rows()).toBe(0);
});

// The test database runs one transaction at a time, so this doesn't prove the row lock (D41).
test("adds sent together are all counted", async () => {
  const user = await shopper();
  await Promise.all(Array.from({ length: 5 }, () => user.add(DOSA)));

  expect(quantities(await user.view())).toEqual([[DOSA, 5]]);
});

test("every refused dish is in the audit log, and accepted ones aren't", async () => {
  const user = await shopper({ diet: "veg", allergens: ["peanut"] });
  await user.add(DOSA);
  await user.refusal(CHICKEN);
  await user.refusal(PEANUT_RICE);
  await user.refusal(CLOSED);
  await user.refusal(OTHER);
  await user.refusal(DOSA, { quantity: 20 });
  const { id } = (await userForToken(api.db, user.token))!;
  const rows = (await api.db.select().from(auditLog)).filter((row) => row.user_id === id);

  expect(rows.map((row) => [row.subject_id, row.reason.split(":")[0]])).toEqual([
    [CHICKEN, "DIET_BLOCKED"],
    [PEANUT_RICE, "ALLERGEN_BLOCKED"],
    [CLOSED, "RESTAURANT_CLOSED"],
    [OTHER, "DIFFERENT_RESTAURANT"],
    [DOSA, "INVALID_QUANTITY"],
  ]);
  expect(rows[0]).toMatchObject({ source: "mcp", action: "add_to_cart", decision: "blocked" });
});
