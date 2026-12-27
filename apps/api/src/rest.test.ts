import { auditLog, eq, orders } from "@twiggy/db";
import { userForToken } from "@twiggy/core";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const NOON = new Date("2026-12-22T12:00:00+05:30");
beforeEach(() => {
  api.clock.now = NOON;
});

type Json = Record<string, unknown>;
type Auth = { bearer?: string; cookie?: string };
type Failure = { status: number; code: string; message: string; details?: Json };

/** Calls REST as one user, whichever way they are signed in. */
function shopper(auth: Auth) {
  const call = (method: string, path: string, body?: unknown) => api.send(method, path, { ...auth, body });
  return {
    call,
    ok: async <T = Json>(method: string, path: string, body?: unknown) => {
      const res = await call(method, path, body);
      const text = await res.text();
      expect(res.ok, text).toBe(true);
      return JSON.parse(text) as T;
    },
    fail: async (method: string, path: string, body?: unknown): Promise<Failure> => {
      const res = await call(method, path, body);
      const { error } = (await res.json()) as { error: Failure };
      return { ...error, status: res.status };
    },
  };
}

let count = 0;
async function member(change: object = {}) {
  const account = { email: `rest${++count}@example.com`, password: "correct horse" };
  await api.send("POST", "/api/auth/signup", { body: { name: "Asha", city: "Bengaluru", ...account, ...change } });
  const login = await api.send("POST", "/api/auth/login", { body: account });
  return shopper({ cookie: login.headers.get("set-cookie")!.split(";")[0]! });
}

const signedIn: [string, () => Promise<ReturnType<typeof shopper>>][] = [
  ["a login session", () => member({ address: "1 Hill Road" })],
  ["a bearer token", async () => shopper({ bearer: await api.evalToken() })],
];

test.each(signedIn)("the whole order works with %s", async (_name, signIn) => {
  const user = await signIn();
  const found = await user.ok<{ restaurants: { id: string }[] }>("POST", "/api/search", { query: "dosa", max_price: 400 });
  expect(found.restaurants.length).toBeGreaterThan(0);
  expect(await user.ok("GET", "/api/restaurants/R001/menu")).toMatchObject({ restaurant: { id: "R001" } });

  const cart = await user.ok("POST", "/api/cart/items", { dish_id: "D0001" });
  expect(cart).toMatchObject({ lines: [{ dish_id: "D0001", quantity: 1 }], total: 343 });
  expect(await user.ok("GET", "/api/cart")).toEqual(cart);

  const { confirmation_id } = await user.ok("POST", "/api/orders/preview");
  const res = await user.call("POST", "/api/orders", { confirmation_id });
  expect(res.status).toBe(201);
  const { order_id } = (await res.json()) as { order_id: string };

  const order = await user.ok("GET", `/api/orders/${order_id}`);
  expect(order).toMatchObject({ order_id, status: "PLACED", eta_minutes_remaining: 40 });
  expect(await user.ok("GET", "/api/orders/latest")).toEqual(order);
  expect(await user.ok("POST", `/api/orders/${order_id}/cancel`)).toMatchObject({ status: "CANCELLED" });
});

test("search takes no body at all, or every filter the tool has", async () => {
  const user = shopper({ bearer: await api.evalToken() });
  expect(await user.ok("POST", "/api/search")).toHaveProperty("restaurants");
  const { restaurants } = await user.ok<{ restaurants: { dishes: { allergens: string[] }[] }[] }>("POST", "/api/search", {
    exclude_allergens: ["milk"],
    limit: 2,
  });
  expect(restaurants).toHaveLength(2);
  expect(restaurants.flatMap((r) => r.dishes).every((dish) => !dish.allergens.includes("dairy"))).toBe(true);
});

describe("the home page's search", () => {
  type Found = { restaurants: { id: string; safe_dishes?: number }[]; excluded_summary: { count: number }; warnings: string[] };

  const withoutCounts = (found: Found) => ({ ...found, restaurants: found.restaurants.map(({ safe_dishes: _, ...restaurant }) => restaurant) });

  test("lists every restaurant of the city that can deliver, while search_restaurants still stops at 10", async () => {
    const user = shopper({ bearer: await api.evalToken() });
    const all = await user.ok<Found>("POST", "/api/restaurants/search");
    expect(all.restaurants).toHaveLength(18); // of Bengaluru's 20, two aren't taking orders
    const tool = await user.ok<Found>("POST", "/api/search", { limit: 20 });
    expect(tool.restaurants).toEqual(withoutCounts(all).restaurants.slice(0, 10));

    const client = await api.connect["SDK v2 client"](await api.evalToken());
    const { inputSchema } = (await client.listTools()).tools.find(({ name }) => name === "search_restaurants")!;
    const { limit, ...filters } = inputSchema.properties as Record<string, { description?: string }>;
    expect(limit).toMatchObject({ type: "integer", description: "Restaurants to return: 5 by default, 10 at most" });
    expect(Object.keys(filters)).toEqual(
      ["query", "cuisine", "veg_only", "max_price", "min_rating", "max_eta_min", "spice_min", "spice_max", "fastest_first", "exclude_allergens"],
    );
  });

  test("counts the dishes that are safe for the user, whatever they search for, as the menu marks them", async () => {
    const user = shopper({ bearer: await api.evalToken({ diet: "jain", allergens: ["peanut"], city: "Bengaluru" }) });
    const { restaurants } = await user.ok<Found>("POST", "/api/restaurants/search", { max_price: 200 });
    expect(restaurants.length).toBeGreaterThan(0);
    for (const { id, safe_dishes } of restaurants) {
      const { dishes } = await user.ok<{ dishes: { name: string; blocked_reason?: string }[] }>("GET", `/api/restaurants/${id}/menu`);
      const safe = dishes.filter(({ blocked_reason }) => !blocked_reason).map(({ name }) => name.replace(/ \(.*\)$/, ""));
      expect(safe_dishes, id).toBe(new Set(safe).size);
    }
  });

  test("reads a sentence and combines it with the filters, as the tool does", async () => {
    const user = shopper({ bearer: await api.evalToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" }) });
    const asked = { query: "something spicy without onion", cuisine: "South Indian", max_price: 300, min_rating: 4 };
    const found = await user.ok<Found>("POST", "/api/restaurants/search", asked);
    expect(found.restaurants.length).toBeGreaterThan(0);
    expect(withoutCounts(found)).toEqual(await user.ok("POST", "/api/search", { ...asked, limit: 10 }));
    expect(found.warnings).toEqual([`Can't filter out "onion".`]);
    expect(await user.fail("POST", "/api/restaurants/search", { query: "allergic to kiwi" })).toMatchObject({ status: 400, code: "UNKNOWN_ALLERGEN" });
  });
});

describe("the same answers as the MCP tools", () => {
  const peanut = { diet: "veg", allergens: ["peanut"] };

  test.each([
    ["search_restaurants", { query: "paneer" }, "POST", "/api/search", 200],
    ["search_restaurants", { exclude_allergens: ["moon dust"] }, "POST", "/api/search", 400],
    ["search_restaurants", { limit: "5" }, "POST", "/api/search", 400],
    ["get_menu", { restaurant_id: "R002" }, "GET", "/api/restaurants/R002/menu", 200],
    ["get_menu", { restaurant_id: "R999" }, "GET", "/api/restaurants/R999/menu", 404],
    ["add_to_cart", { dish_id: "D0001", quantity: 2 }, "POST", "/api/cart/items", 200],
    ["add_to_cart", { dish_id: "D9999" }, "POST", "/api/cart/items", 404],
    ["add_to_cart", { dish_id: "D0001", quantity: 0 }, "POST", "/api/cart/items", 400],
    ["add_to_cart", {}, "POST", "/api/cart/items", 400],
    ["view_cart", {}, "GET", "/api/cart", 200],
    ["preview_order", {}, "POST", "/api/orders/preview", 409],
    ["place_order", { confirmation_id: "cf_x" }, "POST", "/api/orders", 404],
    ["track_order", {}, "GET", "/api/orders/latest", 404],
    ["track_order", { order_id: "ord_x" }, "GET", "/api/orders/ord_x", 404],
    ["cancel_order", { order_id: "ord_x" }, "POST", "/api/orders/ord_x/cancel", 404],
  ])("%s %j", async (tool, args, method, path, status) => {
    const { call } = await api.connectUser(peanut);
    const viaMcp = JSON.parse((await call(tool, args)).text) as Json;
    const res = await shopper({ bearer: await api.evalToken(peanut) }).call(method, path, method === "POST" ? args : undefined);

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(viaMcp);
  });

  test("an unsafe dish is refused, and the audit log says it came over REST", async () => {
    const bearer = await api.evalToken({ allergens: ["gluten"] });
    expect(await shopper({ bearer }).fail("POST", "/api/cart/items", { dish_id: "D0003" })).toMatchObject({
      status: 409,
      code: "ALLERGEN_BLOCKED",
    });

    const user = await userForToken(api.db, NOON, bearer);
    const log = await api.db.select().from(auditLog).where(eq(auditLog.user_id, user!.id));
    expect(log).toMatchObject([{ source: "rest", action: "add_to_cart", decision: "blocked" }]);
  });
});

test("a body that isn't JSON is refused, not read as an empty one", async () => {
  const bearer = await api.evalToken();
  await shopper({ bearer }).ok("POST", "/api/cart/items", { dish_id: "D0001" });
  const res = await api.app.request("/api/orders/preview", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}` },
    body: "{budget: 100}",
  });

  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
});

test.each([
  ["GET", "/api/restaurants/%00/menu", undefined],
  ["GET", "/api/orders/%00", undefined],
  ["POST", "/api/orders/%00/cancel", undefined],
  ["POST", "/api/cart/items", { dish_id: "D0001\0" }],
  ["POST", "/api/orders", { confirmation_id: "\0" }],
])("a NUL character, which Postgres can't take, is refused: %s %s", async (method, path, body) => {
  const user = shopper({ bearer: await api.evalToken() });
  expect(await user.fail(method, path, body)).toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
});

describe("a profile that changes in the middle of an order", () => {
  async function previewed(change: object = {}) {
    const user = await member({ address: "1 Hill Road", ...change });
    await user.ok("POST", "/api/cart/items", { dish_id: "D0003" });
    const { confirmation_id } = await user.ok("POST", "/api/orders/preview");
    return { user, confirmation_id };
  }
  const nothingOrdered = async (user: ReturnType<typeof shopper>) =>
    expect(await user.fail("GET", "/api/orders/latest")).toMatchObject({ code: "ORDER_NOT_FOUND" });

  test("without an address the cart fills, and the preview asks for one", async () => {
    const user = await member();
    await user.ok("POST", "/api/cart/items", { dish_id: "D0001" });
    expect(await user.fail("POST", "/api/orders/preview")).toMatchObject({ status: 409, code: "ADDRESS_REQUIRED" });

    await user.ok("PUT", "/api/profile", { address: "1 Hill Road" });
    expect(await user.ok("POST", "/api/orders/preview")).toMatchObject({ address: "1 Hill Road" });
  });

  test.each([
    ["address", { address: "2 Lake View" }],
    ["map pin", { lat: 12.95, lng: 77.6 }],
  ])("a new %s after the preview needs a new preview", async (_name, change) => {
    const { user, confirmation_id } = await previewed();
    await user.ok("PUT", "/api/profile", change);

    expect(await user.fail("POST", "/api/orders", { confirmation_id })).toMatchObject({ status: 409, code: "CART_CHANGED" });
    await nothingOrdered(user);
  });

  test("moving to another city after the preview asks for an address first", async () => {
    const { user } = await previewed();
    await user.ok("PUT", "/api/profile", { city: "Pune" });

    expect(await user.fail("POST", "/api/orders/preview")).toMatchObject({ code: "ADDRESS_REQUIRED" });
  });

  test("G-ALG: a new allergy after the preview stops the order", async () => {
    const { user, confirmation_id } = await previewed();
    await user.ok("PUT", "/api/profile", { allergens: ["wheat"] });

    expect(await user.fail("POST", "/api/orders", { confirmation_id })).toMatchObject({
      ...{ status: 409, code: "CART_BLOCKED" },
      details: { blocked: [{ dish_id: "D0003" }] },
    });
    await nothingOrdered(user);
  });
});

describe("G-AUTH: signing in", () => {
  const ROUTES = [
    ["POST", "/api/search"],
    ["GET", "/api/restaurants/R001/menu"],
    ["GET", "/api/cart"],
    ["POST", "/api/cart/items"],
    ["POST", "/api/orders/preview"],
    ["POST", "/api/orders"],
    ["GET", "/api/orders/latest"],
    ["GET", "/api/orders/ord_x"],
    ["POST", "/api/orders/ord_x/cancel"],
  ] as const;

  test.each(ROUTES)("%s %s needs it", async (method, path) => {
    const res = await api.send(method, path);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/^Bearer/);
    expect(await res.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  test("a token doesn't work as a cookie, nor a bad bearer next to a good cookie", async () => {
    const token = await api.evalToken();
    expect((await api.send("GET", "/api/cart", { cookie: `twiggy_session=${token}` })).status).toBe(401);

    const account = { email: "both@example.com", password: "correct horse" };
    await api.send("POST", "/api/auth/signup", { body: { name: "Asha", city: "Pune", ...account } });
    const cookie = (await api.send("POST", "/api/auth/login", { body: account })).headers.get("set-cookie")!.split(";")[0]!;
    expect((await api.send("GET", "/api/cart", { cookie })).status).toBe(200);
    expect((await api.send("GET", "/api/cart", { cookie, bearer: "made-up" })).status).toBe(401);
  });

  test("answers aren't cached", async () => {
    const res = await api.send("GET", "/api/cart", { bearer: await api.evalToken() });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

test("G-ISO: another user's order can't be read or cancelled", async () => {
  const [owner, stranger] = [shopper({ bearer: await api.evalToken() }), shopper({ bearer: await api.evalToken() })];
  await owner.ok("POST", "/api/cart/items", { dish_id: "D0001" });
  const { confirmation_id } = await owner.ok("POST", "/api/orders/preview");
  const { order_id } = await owner.ok<{ order_id: string }>("POST", "/api/orders", { confirmation_id });

  expect(await stranger.fail("GET", `/api/orders/${order_id}`)).toMatchObject({ status: 404, code: "ORDER_NOT_FOUND" });
  expect(await stranger.fail("POST", `/api/orders/${order_id}/cancel`)).toMatchObject({ status: 404, code: "ORDER_NOT_FOUND" });
  const [row] = await api.db.select().from(orders).where(eq(orders.id, order_id));
  expect(row?.cancelled_at).toBeNull();
});
