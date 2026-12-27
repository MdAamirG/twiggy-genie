// "Order again" (D134) runs the page's own code against the API, for a user whose diet or allergies changed after the order.
import { afterAll, expect, test } from "vitest";
import { addLines } from "../../web/lib/add-lines.ts";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

type Cart = { lines: { dish_id: string; name: string; quantity: number }[] };
const NOON = new Date("2026-12-22T12:00:00+05:30");

/** One open restaurant that has a dish with meat, a vegetarian one with peanut and one that suits everybody. */
const [meat, peanut, plain] = restaurantRows
  .filter(({ is_open }) => is_open)
  .map(({ id }) => dishRows.filter(({ restaurant_id }) => restaurant_id === id))
  .map((menu) => [
    menu.find((dish) => dish.veg_type === "nonveg" && !dish.allergens.includes("peanut")),
    menu.find((dish) => dish.veg_type === "veg" && dish.allergens.includes("peanut")),
    menu.find((dish) => dish.veg_type === "veg" && dish.allergens.length === 0),
  ])
  .find((three) => three.every(Boolean)) as [(typeof dishRows)[number], (typeof dishRows)[number], (typeof dishRows)[number]];
const city = restaurantRows.find(({ id }) => id === meat.restaurant_id)!.city;

/** A user with an account of their own, who had all three dishes delivered. */
async function customer() {
  api.clock.now = NOON;
  const login = { email: `${crypto.randomUUID()}@example.com`, password: "a long enough password" };
  const signup = await api.send("POST", "/api/auth/signup", { body: { ...login, name: "Asha", city, address: `1 Test Street, ${city}`, diet: "nonveg", allergens: [] } });
  expect(signup.status).toBe(201);
  const cookie = (await api.send("POST", "/api/auth/login", { body: login })).headers.get("set-cookie")!.split(";")[0]!;
  const call = async <T>(method: "GET" | "POST" | "PUT", path: string, body?: object) => {
    const res = await api.send(method, path, { cookie, body });
    const answer = (await res.json()) as T & { error?: object };
    if (!res.ok) throw Object.assign(new Error(path), answer.error); // as the page's own callApi does
    return answer;
  };
  const add = (body: object) => call<Cart>("POST", "/api/cart/items", body);
  for (const [n, { id }] of [meat, peanut, plain].entries()) await add({ dish_id: id, quantity: n + 1 });
  const { confirmation_id, total } = await call<{ confirmation_id: string; total: number }>("POST", "/api/orders/preview");
  const { order_id } = await call<{ order_id: string }>("POST", "/api/orders", { confirmation_id, acknowledge_total: total });
  api.clock.now = new Date(NOON.getTime() + 3 * 60 * 60_000);
  const order = await call<Cart & { status: string }>("GET", `/api/orders/${order_id}`);
  expect(order.status).toBe("DELIVERED");
  const inCart = async () => (await call<Cart>("GET", "/api/cart")).lines.map(({ dish_id, quantity }) => [dish_id, quantity]).sort();
  return { call, inCart, again: (options: { replace?: boolean; exclude_allergens?: string[] } = {}) => addLines(order.lines, { replace: false, ...options }, add) };
}
const refusals = ({ refused }: { refused: { line: { dish_id: string }; error: unknown }[] }) => refused.map(({ line, error }) => [line.dish_id, (error as { code: string }).code]).sort();
const all = [[meat.id, 1], [peanut.id, 2], [plain.id, 3]].sort();

test("the same dishes and quantities go into the cart, and nothing is ordered", async () => {
  const user = await customer();
  expect((await user.again()).refused).toEqual([]);
  expect(await user.inCart()).toEqual(all);
  expect((await user.call<{ orders: object[] }>("GET", "/api/orders")).orders).toHaveLength(1);
});

test("G-DIET: someone who went vegetarian since doesn't get the meat again", async () => {
  const user = await customer();
  await user.call("PUT", "/api/profile", { diet: "veg" });
  expect(refusals(await user.again())).toEqual([[meat.id, "DIET_BLOCKED"]]);
  expect(await user.inCart()).toEqual(all.filter(([id]) => id !== meat.id));
});

test("G-ALLERGY: a new allergy keeps its dish out, from the profile or from the cart it goes into", async () => {
  const user = await customer();
  await user.call("PUT", "/api/profile", { allergens: ["peanut"] });
  expect(refusals(await user.again())).toEqual([[peanut.id, "ALLERGEN_BLOCKED"]]);
  expect(await user.inCart()).toEqual(all.filter(([id]) => id !== peanut.id));

  const other = await customer();
  expect(refusals(await other.again({ exclude_allergens: ["peanut"] }))).toEqual([[peanut.id, "ALLERGEN_BLOCKED"]]);
  expect(await other.inCart()).toEqual(all.filter(([id]) => id !== peanut.id));
});

test("a cart from another restaurant is only replaced after the user says so", async () => {
  const user = await customer();
  const elsewhere = dishRows.find((dish) => dish.restaurant_id !== meat.restaurant_id && restaurantRows.some(({ id, is_open, city: there }) => id === dish.restaurant_id && is_open && there === city))!;
  await user.call("POST", "/api/cart/items", { dish_id: elsewhere.id, quantity: 1 });
  expect((await user.again()).old).toMatchObject({ restaurant: restaurantRows.find(({ id }) => id === elsewhere.restaurant_id)!.name });
  expect(await user.inCart()).toEqual([[elsewhere.id, 1]]);

  expect((await user.again({ replace: true })).refused).toEqual([]);
  expect(await user.inCart()).toEqual(all);
});
