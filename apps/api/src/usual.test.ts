import { ensureDemoUsers } from "@twiggy/core";
import { eq, restaurants } from "@twiggy/db";
import { afterAll, beforeEach, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
await ensureDemoUsers(api.db, api.clock.now);
afterAll(() => api.stop());

const NOON = new Date("2026-12-22T12:00:00+05:30");
beforeEach(() => {
  api.clock.now = NOON;
});

type Usual = { restaurant: { id: string; name: string }; lines: { dish_id: string; name: string; quantity: number; price: number; line_total: number }[]; total: number };

async function customer() {
  const account = { email: `usual-${crypto.randomUUID()}@example.com`, password: "correct horse" };
  await api.send("POST", "/api/auth/signup", { body: { name: "Asha", city: "Bengaluru", address: "1 Hill Road", ...account } });
  const cookie = (await api.send("POST", "/api/auth/login", { body: account })).headers.get("set-cookie")!.split(";")[0]!;
  const ok = async <T>(method: string, path: string, body?: object) => {
    const res = await api.send(method, path, { cookie, body });
    expect(res.ok, await res.clone().text()).toBe(true);
    return (await res.json()) as T;
  };
  return {
    ok,
    /** Orders these quantities, a minute after the last order. */
    order: async (dishes: Record<string, number>) => {
      api.clock.now = new Date(api.clock.now.getTime() + 60_000);
      for (const [dish_id, quantity] of Object.entries(dishes)) await ok("POST", "/api/cart/items", { dish_id, quantity });
      const { confirmation_id, total } = await ok<{ confirmation_id: string; total: number }>("POST", "/api/orders/preview");
      return (await ok<{ order_id: string }>("POST", "/api/orders", { confirmation_id, acknowledge_total: total })).order_id;
    },
    usual: async () => (await ok<{ usual?: Usual }>("GET", "/api/usual")).usual,
    dishes: async function () {
      return (await this.usual())?.lines.map(({ dish_id, quantity }) => [dish_id, quantity]);
    },
  };
}

// D0001 and D0005 are from R001. D0152 is from R007, also in Bengaluru.
const OTHER = { D0152: 1 };

test("one order makes no usual, two do, in the quantity of the latest, and only with the dishes that came back", async () => {
  const user = await customer();
  expect(await user.usual()).toBeUndefined();
  await user.order({ D0001: 1 });
  expect(await user.usual()).toBeUndefined();
  await user.order({ D0001: 3, D0005: 1 });
  expect(await user.usual()).toMatchObject({
    restaurant: { id: "R001", name: "Chaat Hub 1" },
    lines: [{ dish_id: "D0001", name: "Mysore Masala Dosa", quantity: 3, price: 343, line_total: 1029 }],
    total: 1029,
  });
});

test("the quantity is that of the latest order with the dish, even if a newer order doesn't have it", async () => {
  const user = await customer();
  await user.order({ D0001: 1, D0005: 1 });
  await user.order({ D0001: 2, D0005: 1 });
  await user.order({ D0005: 4 });
  expect(await user.dishes()).toEqual([["D0001", 2], ["D0005", 4]]);
});

test("cancelled orders don't count", async () => {
  const user = await customer();
  await user.order({ D0001: 1 });
  const second = await user.order({ D0001: 1 });
  await user.ok("POST", `/api/orders/${second}/cancel`);
  expect(await user.usual()).toBeUndefined();
});

test("the restaurant with the most orders wins, and between equals the latest one", async () => {
  const user = await customer();
  await user.order({ D0001: 1 });
  await user.order({ D0001: 1 });
  await user.order(OTHER);
  await user.order(OTHER);
  expect(await user.dishes()).toEqual([["D0152", 1]]);
  await user.order({ D0001: 1 });
  await user.order({ D0001: 1 });
  await user.order(OTHER);
  expect(await user.dishes()).toEqual([["D0001", 1]]);
});

test("it leaves out a dish that is unsafe today", async () => {
  const user = await customer();
  await user.order({ D0001: 1, D0005: 1 });
  await user.order({ D0001: 1, D0005: 1 });
  await user.ok("PUT", "/api/profile", { diet: "jain" }); // D0001 has onion
  expect(await user.dishes()).toEqual([["D0005", 1]]);
});

test("there is none if every dish is unsafe, the user has moved, or the restaurant takes no orders", async () => {
  const user = await customer();
  await user.order({ D0001: 1 });
  await user.order({ D0001: 1 });
  await user.ok("PUT", "/api/profile", { diet: "jain" });
  expect(await user.usual()).toBeUndefined();
  await user.ok("PUT", "/api/profile", { diet: "nonveg", city: "Mumbai", address: "8 Marine Drive" });
  expect(await user.usual()).toBeUndefined();
  await user.ok("PUT", "/api/profile", { city: "Bengaluru", address: "1 Hill Road" });
  expect(await user.usual()).toBeDefined();
  await api.db.update(restaurants).set({ is_open: false }).where(eq(restaurants.id, "R001"));
  expect(await user.usual()).toBeUndefined();
  await api.db.update(restaurants).set({ is_open: true }).where(eq(restaurants.id, "R001"));
});

test.each([
  ["veg@example.com", "twiggy-veg-demo", { D1201: 1, D1206: 1 }],
  ["jain@example.com", "twiggy-jain-demo", { D1832: 1, D1833: 1 }],
  ["nonveg@example.com", "twiggy-nonveg-demo", { D0805: 2, D0813: 1 }],
])("G-ISO: each demo user has their own usual: %s", async (email, password, dishes) => {
  const login = await api.send("POST", "/api/auth/login", { body: { email, password } });
  const res = await api.send("GET", "/api/usual", { cookie: login.headers.get("set-cookie")!.split(";")[0]! });
  const { usual } = (await res.json()) as { usual: Usual };
  expect(Object.fromEntries(usual.lines.map(({ dish_id, quantity }) => [dish_id, quantity]))).toEqual(dishes);
});
