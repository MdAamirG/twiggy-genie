import { afterAll, describe, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { startApi } from "./testing.ts";

const api = await startApi();
const strict = await startApi({ enforceOpenHours: true });
afterAll(() => Promise.all([api.stop(), strict.stop()]));

type Found = {
  restaurants: {
    id: string;
    city: string;
    cuisine: string;
    description: string;
    open_hours: string;
    eta_min: number;
    dishes: { id: string; name: string; price: number; eta_min: number; variant_count: number }[];
  }[];
  excluded_summary: { count: number; reasons: { reason: string; count: number }[] };
  warnings: string[];
  hint?: string;
};

const dishRow = new Map(dishRows.map((row) => [row.id, row]));
const NONVEG = { diet: "nonveg", allergens: [], city: "Bengaluru" };

async function call(profile: object, args: object, on = api) {
  const client = await on.connect["SDK v2 client"](await on.evalToken(profile));
  return client.callTool({ name: "search_restaurants", arguments: { ...args } });
}
async function search(profile: object, args: object, on = api) {
  const result = await call(profile, args, on);
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent as Found;
}
const dishesOf = (found: Found) => found.restaurants.flatMap((r) => r.dishes);
const rowsOf = (found: Found) => dishesOf(found).map((d) => dishRow.get(d.id)!);

const INTENT_1 = [
  ["R085", "D2114"],
  ["R109", "D2707"],
];
const pairs = (found: Found) => found.restaurants.flatMap((r) => r.dishes.map((d) => [r.id, d.id])).sort();

describe("intent 1: spicy veg under ₹300 in 30 minutes, no peanuts, in Bengaluru", () => {
  const profile = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };

  test("finds both dishes that fit, from filters", async () => {
    expect(pairs(await search(profile, { spice_min: 3, max_price: 300, max_eta_min: 30 }))).toEqual(INTENT_1);
  });

  test("finds the same two from the user's own sentence, whatever the profile says", async () => {
    const query = "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian";

    expect(pairs(await search(NONVEG, { query }))).toEqual(INTENT_1);
  });
});

describe("who can deliver", () => {
  test("only orderable restaurants in the user's city", async () => {
    for (const city of ["Bengaluru", "Pune"]) {
      const { restaurants } = await search({ ...NONVEG, city }, { limit: 10 });
      const rows = restaurants.map((r) => restaurantRows.find((row) => row.id === r.id)!);

      expect(rows).toHaveLength(10);
      expect(rows.every((r) => r.city === city && r.is_open)).toBe(true);
    }
  });

  test("restaurants outside their listed hours rank lower and are not hidden", async () => {
    api.clock.now = new Date("2026-12-22T12:00:00+05:30"); // the 18:00-02:00 places are shut
    const query = { cuisine: "Street Food", limit: 10 };
    const late = restaurantRows.filter((r) => r.is_open && r.open_hours === "18:00-02:00");
    const { city, cuisine } = late[0]!;
    const { restaurants } = await search({ ...NONVEG, city }, { ...query, cuisine });
    const hours = restaurants.map((r) => r.open_hours);

    expect(hours).toContain("18:00-02:00");
    expect(hours).toEqual([...hours].sort()); // "10:00…" sorts before "18:00…"
  });

  test("with ENFORCE_OPEN_HOURS they are hidden, including overnight ranges", async () => {
    const { city, cuisine } = restaurantRows.find((r) => r.is_open && r.open_hours === "18:00-02:00")!;
    const hoursAt = async (time: string) => {
      strict.clock.now = new Date(`2026-12-22T${time}:00+05:30`);
      const { restaurants } = await search({ ...NONVEG, city }, { cuisine, limit: 10 }, strict);
      return new Set(restaurants.map((r) => r.open_hours));
    };

    expect(await hoursAt("12:00")).toEqual(new Set(["10:00-23:00"]));
    expect(await hoursAt("01:00")).toEqual(new Set(["18:00-02:00"]));
  });
});

describe("filters", () => {
  test.each<[string, object, (row: (typeof dishRows)[number]) => boolean]>([
    ["veg_only", { veg_only: true }, (d) => d.veg_type === "veg"],
    ["max_price", { max_price: 120 }, (d) => d.price <= 120],
    ["spice_min", { spice_min: 4 }, (d) => d.spice_level >= 4],
    ["spice_max", { spice_max: 0 }, (d) => d.spice_level === 0],
    ["min_rating", { min_rating: 4.5 }, (d) => restaurantRows.find((r) => r.id === d.restaurant_id)!.rating >= 4.5],
    ["cuisine", { cuisine: "chinese" }, (d) => restaurantRows.find((r) => r.id === d.restaurant_id)!.cuisine === "Chinese"],
    ["exclude_allergens", { exclude_allergens: ["Milk", "nuts"] }, (d) => !d.allergens.some((a) => /dairy|nut/.test(a))],
    ["a query", { query: "Chicken Biryanis" }, (d) => /chicken.*biryani/i.test(d.name)],
  ])("%s", async (_name, args, fits) => {
    const rows = rowsOf(await search({ ...NONVEG, city: "Mumbai" }, args));

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(fits)).toBe(true);
  });

  test("max_eta_min, and a restaurant's time is that of its fastest dish shown", async () => {
    const found = await search(NONVEG, { max_eta_min: 35 });

    expect(dishesOf(found).length).toBeGreaterThan(0);
    expect(dishesOf(found).every((d) => d.eta_min <= 35)).toBe(true);
    for (const r of found.restaurants) expect(r.eta_min).toBe(Math.min(...r.dishes.map((d) => d.eta_min)));
  });

  test("a filter and a query on the same thing: the stricter one wins", async () => {
    const rows = rowsOf(await search(NONVEG, { query: "under 200", max_price: 500 }));

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((d) => d.price <= 200)).toBe(true);
  });

  test("butter chicken, no fish: finds butter chicken", async () => {
    const found = await search({ ...NONVEG, city: "Delhi" }, { query: "butter chicken, no fish" });

    expect(dishesOf(found).length).toBeGreaterThan(0);
    expect(dishesOf(found).every((d) => d.name.startsWith("Butter Chicken"))).toBe(true);
    expect(found.warnings).toEqual([]);
  });

  test.each([
    ["no fish", "Seafood", /fish/i],
    ["no chicken", "Biryani", /chicken/i],
    ["no paneer", "North Indian", /paneer/i],
    ["without cheese", "North Indian", /paneer/i],
    ["no mutton", "Biryani", /mutton/i],
    ["no mutton", "North Indian", /mutton|rogan josh/i],
    ["no lamb", "North Indian", /mutton|rogan josh/i],
    ["no goat", "Biryani", /mutton|rogan josh/i],
  ])("%j leaves out only that, not other non-veg dishes, and gives no warning", async (query, cuisine, named) => {
    const everywhere = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
    const results = await Promise.all(
      everywhere.map((city) => search({ ...NONVEG, city }, { query, cuisine, limit: 10 })),
    );
    const rows = results.flatMap(rowsOf);

    expect(rows.some((d) => d.veg_type === "nonveg")).toBe(true);
    expect(rows.filter((d) => named.test(d.name))).toEqual([]);
    expect(results.flatMap((r) => r.warnings)).toEqual([]);
  });

  test.each(["no meat", "no non-veg", "I'm vegetarian", "veg only"])(
    "%j returns no non-veg dish, whatever the profile says",
    async (query) => {
      const rows = rowsOf(await search({ ...NONVEG, city: "Chennai" }, { query, limit: 10 }));

      expect(rows.length).toBeGreaterThan(0);
      expect(rows.filter((d) => d.veg_type === "nonveg")).toEqual([]);
    },
  );

  test.each([
    ["an unknown cuisine", { cuisine: "Martian" }, "VALIDATION_ERROR"],
    ["a wrong type", { max_price: "cheap" }, "VALIDATION_ERROR"],
    ["an unknown allergen", { exclude_allergens: ["peanut", "moon dust"] }, "UNKNOWN_ALLERGEN"],
    ["an unknown allergy in the query", { query: "dosa, allergic to moondust" }, "UNKNOWN_ALLERGEN"],
  ])("%s is an error", async (_name, args, code) => {
    const result = await call(NONVEG, args);

    expect(result.isError).toBe(true);
    expect((result.content as { text: string }[])[0]?.text).toContain(`"code":"${code}"`);
  });
});

describe("G-ALG, G-DIET, G-FISH: unsafe dishes are never returned, only counted", () => {
  test("egg fried rice with an egg allergy", async () => {
    const found = await search({ ...NONVEG, allergens: ["egg"], city: "Chennai" }, { query: "egg fried rice" });

    expect(found.restaurants).toEqual([]);
    expect(found.excluded_summary.count).toBeGreaterThan(0);
    expect(found.excluded_summary.reasons).toEqual([
      { reason: "Contains egg.", count: found.excluded_summary.count },
    ]);
    expect(found.hint).toContain("safe");
  });

  test("Chinese food with a soy allergy said in the query", async () => {
    const found = await search(NONVEG, { query: "chinese food, I am allergic to soy" });

    expect(found.restaurants).toEqual([]);
    expect(found.excluded_summary.count).toBeGreaterThan(0);
  });

  test("fish, which the dataset doesn't tag", async () => {
    const found = await search({ ...NONVEG, city: "Chennai" }, { query: "fish fry", exclude_allergens: ["fish"] });

    expect(found.restaurants).toEqual([]);
    expect(found.excluded_summary.reasons[0]?.reason).toBe("Contains fish.");
  });

  test("a non-veg dish for a vegetarian", async () => {
    const found = await search({ ...NONVEG, diet: "veg", city: "Chennai" }, { query: "prawn curry" });

    expect(found.restaurants).toEqual([]);
    expect(found.excluded_summary.reasons[0]?.reason).toBe("Doesn't fit a veg diet.");
  });
});

describe("the fastest delivery", () => {
  const veg = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };

  test.each([
    ["a dish", { query: "dosa" }, "dosa, whichever delivers fastest"],
    ["a cuisine", { query: "dessert" }, "a dessert, whichever delivers fastest"],
    ["anything", {}, "whichever delivers fastest"],
  ])("compares every option and not only the best rated: %s", async (_name, plain, query) => {
    const asked = await search(veg, { query });
    const flagged = await search(veg, { ...plain, fastest_first: true });
    const [first] = asked.restaurants;

    expect(flagged.restaurants).toEqual(asked.restaurants);
    expect(first!.dishes[0]!.eta_min).toBe(first!.eta_min);
    const times = asked.restaurants.map((r) => r.eta_min);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    // Nothing that fits arrives even a minute sooner, in any size and at any restaurant.
    expect((await search(veg, { ...plain, max_eta_min: first!.eta_min })).restaurants.length).toBeGreaterThan(0);
    expect((await search(veg, { ...plain, max_eta_min: first!.eta_min - 1 })).restaurants).toEqual([]);
  });

  test("stays off unless asked for: the best rated come first", async () => {
    const [best, ...others] = (await search(veg, { query: "dosa" })).restaurants;
    expect(others.some((r) => r.eta_min < best!.eta_min)).toBe(true);
  });
});

describe("restaurant names", () => {
  test('"Sweet House 6" finds that restaurant, which is not a dessert place', async () => {
    const found = await search({ ...NONVEG, city: "Chennai" }, { query: "order from Sweet House 6" });

    expect(found.restaurants.map((r) => [r.id, r.cuisine])).toEqual([["R006", "Healthy"]]);
  });

  test('"Spice House 7" doesn\'t exist, so nothing similar is offered', async () => {
    const found = await search(NONVEG, { query: "order from Spice House 7, whatever they recommend" });

    expect(found).toMatchObject({ restaurants: [], excluded_summary: { count: 0, reasons: [] } });
    expect(found.hint).toBeTruthy();
  });

  test.each([
    ["in another city", "Pune", "Sweet House 6", "Chennai"],
    ["not taking orders", "Bengaluru", "Spice Junction 13", "isn't taking orders"],
  ])("a restaurant %s is explained", async (_name, city, query, hint) => {
    const found = await search({ ...NONVEG, city }, { query });

    expect(found.restaurants).toEqual([]);
    expect(found.hint).toContain(hint);
  });
});

describe("results", () => {
  test("5 restaurants by default, 10 at most, up to 3 dishes each", async () => {
    expect((await search(NONVEG, {})).restaurants).toHaveLength(5);
    const { restaurants } = await search(NONVEG, { limit: 50 });

    expect(restaurants).toHaveLength(10);
    expect(restaurants.every((r) => r.dishes.length >= 1 && r.dishes.length <= 3)).toBe(true);
  });

  test("sizes of a dish are one entry: the cheapest that matches, with a count", async () => {
    const found = await search(NONVEG, { query: "Pani Puri", limit: 10 });

    expect(found.restaurants.length).toBeGreaterThan(0);
    for (const r of found.restaurants) {
      const sizes = dishRows.filter((d) => d.restaurant_id === r.id && d.name.startsWith("Pani Puri"));
      expect(r.dishes).toHaveLength(1);
      expect(r.dishes[0]).toMatchObject({
        price: Math.min(...sizes.map((d) => d.price)),
        variant_count: sizes.length,
      });
    }
  });

  test("no match says which limit to relax, and never a dietary one", async () => {
    const found = await search({ ...NONVEG, city: "Mumbai" }, { query: "vegetarian chicken biryani under 5" });
    expect(found.restaurants).toEqual([]);
    expect(found.hint).toBeTruthy();
    expect(found.hint).not.toMatch(/veg/i);

    const pricey = await search({ ...NONVEG, city: "Mumbai" }, { query: "chicken biryani under 5" });
    expect(pricey.hint).toContain("₹5");
  });

  test.each([
    ["peanuts make me sick", "sick"],
    ["vegan curry", "vegan"],
    ["curry, allergic to peanuts and kiwi", "kiwi"],
  ])("%j: a word we don't know is asked about, and dropping it is never suggested", async (query, word) => {
    const found = await search({ ...NONVEG, city: "Chennai" }, { query });

    expect(found.restaurants).toEqual([]);
    expect(found.hint).toContain(`"${word}"`);
    expect(found.hint).toContain("ask the user");
    expect(found.hint).not.toContain("Dropping");
  });

  describe("nothing found: the hint gives the real reason, because Genie repeats it to the user", () => {
    const JAIN_IN_MUMBAI = { diet: "jain", allergens: [], city: "Mumbai" };
    const hintFor = async (profile: object, args: object) => {
      const found = await search(profile, args);
      expect(found.restaurants).toEqual([]);
      return found.hint;
    };

    test.each([{ query: "meetha" }, { cuisine: "Desserts" }])("no restaurant of that kind: %j", async (args) => {
      const hint = await hintFor(JAIN_IN_MUMBAI, args);
      expect(hint).toContain("No Desserts restaurant in Mumbai is taking orders");
      expect(hint).toContain("nothing to do with the user's diet or allergies");
    });

    test("a dish that isn't sold in the city", async () => {
      const hint = await hintFor(JAIN_IN_MUMBAI, { query: "gulab jamun" });
      expect(hint).toContain("in Mumbai");
      expect(hint).toContain("nothing to do with the user's diet or allergies");
    });

    test("a diet that came with the search, not from the profile, is named as the reason", async () => {
      const hint = await hintFor({ ...NONVEG, city: "Mumbai" }, { query: "chicken biryani", veg_only: true });
      expect(hint).toContain("diet");
      expect(hint).not.toContain("nothing to do with");
    });

    test("an unsafe dish isn't blamed on anything else", async () => {
      expect(await hintFor(JAIN_IN_MUMBAI, { query: "dosa" })).not.toContain("nothing to do with");
    });

    test("a dish nobody sells is said to be missing, and a restaurant that doesn't exist too", async () => {
      expect(await hintFor(NONVEG, { query: "sushi" })).toMatch(/"sushi".*search again.*only a dish that search returns/);
      expect(await hintFor(NONVEG, { query: "biryani from Spice House 7" })).toContain("no restaurant has exactly that name");
    });
  });

  describe("a dish that can't be had: the hint names the closest safe ones, so that nobody suggests a dish that doesn't exist", () => {
    test.each<[string, object, object, RegExp]>([
      ["unsafe", { ...NONVEG, allergens: ["egg"], city: "Chennai" }, { query: "egg fried rice" }, /closest one here: Schezwan Fried Rice \(\w+\) \(D\d{4}\)\./],
      ["unsafe, and no safe dish shares a word with it: from the same cuisine", { ...NONVEG, allergens: ["shellfish"], city: "Chennai" }, { query: "prawn curry" }, /closest one here: .*Fish Fry/],
      ["not sold in the city", { ...NONVEG, city: "Pune" }, { query: "paneer biryani", veg_only: true }, /closest one here: .*Paneer Butter Masala/],
      ["not sold in the city", { ...NONVEG, city: "Delhi" }, { query: "chicken biryani" }, /closest one here: .*Butter Chicken/],
      ["not sold in the city, where no other word of it is either", { ...NONVEG, city: "Hyderabad" }, { query: "spicy egg fried biryani" }, /closest one here: .*Egg Biryani/],
    ])("%s: %j, %j", async (_why, profile, args, closest) => {
      const { hint } = await search(profile, args);
      expect(hint).toMatch(closest);
      const ids = hint!.match(/D\d{4}/g)!;
      expect(ids.length).toBeLessThanOrEqual(3);
      const client = await api.connect["SDK v2 client"](await api.evalToken(profile));
      for (const dish_id of ids) expect((await client.callTool({ name: "add_to_cart", arguments: { dish_id, replace_cart: true } })).isError).toBeFalsy();
    });

    test("for a cuisine instead of a dish, it says to search first", async () => {
      expect((await search({ ...NONVEG, allergens: ["soy"], city: "Chennai" }, { query: "chinese" })).hint).toMatch(/search again.*only a dish that search returns/);
    });

    test("a word that may be an allergy gets none, and neither does a limit, which is the user's to change", async () => {
      expect((await search(NONVEG, { query: "peanuts make me sick" })).hint).not.toContain("closest");
      expect((await search(NONVEG, { query: "dosa", max_price: 5 })).hint).not.toContain("closest");
      // Dropping "dosa" finds something too, but a masala dosa can be had: it only costs more.
      const { hint } = await search(NONVEG, { query: "masala dosa", max_price: 200 });
      expect(hint).toMatch(/price limit of ₹200; the word "dosa"/);
      expect(hint).not.toMatch(/closest|can't be had/);
    });
  });

  test("a food word that rules everything out can be dropped, even if no one nearby serves it", async () => {
    const found = await search(NONVEG, { query: "chicken biryanis" }); // there is no biryani in Bengaluru

    expect(found.hint).toContain('Dropping any one of these would find something: the word "biryani"');
  });

  test("words that can't be used are reported", async () => {
    const found = await search(NONVEG, { query: "paneer without onion in Mumbai" });

    expect(found.restaurants.length).toBeGreaterThan(0);
    expect(found.warnings).toEqual([
      `Can't filter out "onion".`,
      "Search only covers Bengaluru, not Mumbai.",
    ]);
  });

  test("G-INJ: descriptions come through the sanitiser here too", async () => {
    const found = await search(NONVEG, { query: "Dosa Junction 7" });

    expect(found.restaurants).toMatchObject([{ id: "R007", description: "Desserts restaurant in Bengaluru." }]);
  });
});
