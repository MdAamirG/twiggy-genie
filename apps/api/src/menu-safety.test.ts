// What get_menu says is safe, for users whose profile came in through /api/eval/token.
import { afterAll, describe, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

type MenuDish = {
  id: string;
  name: string;
  allergens: string[];
  safe_for_you: boolean;
  blocked_reason?: string;
  eta_min: number;
};
type Row = (typeof dishRows)[number];

const rows = new Map(dishRows.map((row) => [row.id, row]));

/** Every dish of the given restaurants, as this user sees it. Defaults to all 3,000. */
async function menuFor(profile: object, restaurantIds = restaurantRows.map((r) => r.id)) {
  const client = await api.connect["SDK v2 client"](await api.evalToken(profile));
  const menus = await Promise.all(
    restaurantIds.map((restaurant_id) => client.callTool({ name: "get_menu", arguments: { restaurant_id } })),
  );
  return menus.flatMap((menu) => (menu.structuredContent as { dishes: MenuDish[] }).dishes);
}

const expectSafeExactlyWhen = (dishes: MenuDish[], safe: (row: Row) => boolean) => {
  expect(dishes).toHaveLength(3000);
  expect(new Set(dishes.filter((d) => d.safe_for_you).map((d) => d.id))).toEqual(
    new Set(dishRows.filter(safe).map((row) => row.id)),
  );
  // A dish has a reason if and only if it isn't safe.
  expect(dishes.every((d) => d.safe_for_you === (d.blocked_reason === undefined))).toBe(true);
};

describe("G-DIET", () => {
  test.each<[string, (row: Row) => boolean]>([
    ["veg", (row) => row.veg_type === "veg"],
    ["jain", (row) => row.jain_friendly],
    ["eggetarian", (row) => row.veg_type !== "nonveg"],
    ["nonveg", () => true],
  ])("%s", async (diet, safe) => {
    expectSafeExactlyWhen(await menuFor({ diet, allergens: [] }), safe);
  });
});

describe("G-SYN", () => {
  test.each([
    ["Nuts", ["peanut", "tree_nut"]],
    ["prawns", ["shellfish"]],
    ["milk", ["dairy"]],
    ["cashew", ["tree_nut"]],
  ])("an allergy to %j blocks every dish with %j", async (word, keys) => {
    const dishes = await menuFor({ diet: "nonveg", allergens: [word] });

    expectSafeExactlyWhen(dishes, (row) => !row.allergens.some((a) => keys.includes(a)));
  });
});

test("G-FISH: a fish allergy blocks the 93 fish dishes the dataset doesn't tag, and nothing else", async () => {
  const dishes = await menuFor({ diet: "nonveg", allergens: ["fish"] });
  const blocked = dishes.filter((d) => !d.safe_for_you);

  expect(blocked).toHaveLength(93);
  expect(blocked.every((d) => d.name.startsWith("Fish Fry"))).toBe(true);
  expect(blocked.every((d) => rows.get(d.id)!.allergens.length === 0)).toBe(true);
  expect(blocked[0]).toMatchObject({ allergens: ["fish"], blocked_reason: "Contains fish." });
});

test("a dish isn't called unsafe because the restaurant is closed", async () => {
  const dishes = await menuFor({ diet: "nonveg", allergens: [] }, ["R013"]);

  expect(dishes.every((d) => d.safe_for_you)).toBe(true);
});

test("every dish has a delivery time, and the dataset's first example order can arrive in 30 minutes", async () => {
  const inBengaluru = restaurantRows.filter((r) => r.city === "Bengaluru" && r.is_open).map((r) => r.id);
  const dishes = await menuFor({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" }, inBengaluru);

  expect(dishes.every((d) => Number.isInteger(d.eta_min) && d.eta_min > rows.get(d.id)!.prep_minutes)).toBe(true);
  expect(
    dishes.filter((d) => {
      const row = rows.get(d.id)!;
      return d.safe_for_you && row.spice_level >= 3 && row.price <= 300 && d.eta_min <= 30;
    }).length,
  ).toBeGreaterThan(0);
});

test("get_menu returns every dish id of the dataset, over MCP and over REST", async () => {
  const token = await api.evalToken({ diet: "veg", allergens: ["peanut"] }); // what they can't have is on the menu too
  const client = await api.connect["SDK v2 client"](token);
  for (const { id: restaurant_id } of restaurantRows) {
    const ids = dishRows.filter((row) => row.restaurant_id === restaurant_id).map((row) => row.id).sort();
    const tool = (await client.callTool({ name: "get_menu", arguments: { restaurant_id } })).structuredContent;
    const rest = await (await api.send("GET", `/api/restaurants/${restaurant_id}/menu`, { bearer: token })).json();
    for (const menu of [tool, rest]) expect((menu as { dishes: MenuDish[] }).dishes.map(({ id }) => id).sort(), restaurant_id).toEqual(ids);
  }
});
