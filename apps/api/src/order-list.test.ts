import { afterAll, beforeEach, expect, test } from "vitest";
import { withNews } from "../../web/lib/order.ts";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const NOON = new Date("2026-12-22T12:00:00+05:30");
beforeEach(() => {
  api.clock.now = NOON;
});

type Listed = { order_id: string; status: string; total: number; restaurant: { name: string }; lines: { name: string; quantity: number }[] };

async function customer() {
  const user = await api.connectUser({ budget: 100_000 });
  return {
    ...user,
    order: async (minutesLater = 1) => {
      api.clock.now = new Date(api.clock.now.getTime() + minutesLater * 60_000);
      await user.succeed("add_to_cart", { dish_id: "D0001" });
      const { confirmation_id } = await user.succeed<{ confirmation_id: string }>("preview_order");
      return (await user.succeed<{ order_id: string }>("place_order", { confirmation_id })).order_id;
    },
    list: async () => {
      const res = await api.send("GET", "/api/orders", { bearer: user.token });
      expect(res.status).toBe(200);
      return ((await res.json()) as { orders: Listed[] }).orders;
    },
  };
}

test("active orders come first, then the others, the newest first in each", async () => {
  const user = await customer();
  expect(await user.list()).toEqual([]);
  const delivered = await user.order();
  const active = [await user.order(100), await user.order()];
  const cancelled = await user.order();
  await user.succeed("cancel_order", { order_id: cancelled });

  const list = await user.list();
  expect(list.map(({ order_id, status }) => [order_id, status])).toEqual([
    [active[1], "ACCEPTED"],
    [active[0], "PREPARING"],
    [cancelled, "CANCELLED"],
    [delivered, "DELIVERED"],
  ]);
  const { other_active_orders: _, ...tracked } = await user.succeed<Listed & { other_active_orders?: object }>("track_order", { order_id: active[1] });
  expect(list[0]).toEqual(tracked);
});

test("only the latest 20 of the orders that are over", async () => {
  const user = await customer();
  const ids: string[] = [];
  for (let n = 0; n < 22; n++) ids.push(await user.order(100));
  const list = await user.list();
  expect(list.map(({ order_id }) => order_id)).toEqual(ids.slice(1).reverse()); // the newest is still active
});

test("G-ISO, G-AUTH: nobody sees another user's orders, or any without a login", async () => {
  const [one, other] = [await customer(), await customer()];
  await one.order();
  expect(await other.list()).toEqual([]);
  expect((await api.send("GET", "/api/orders")).status).toBe(401);
});

test("in the chat, each order has one line, which changes where it stands (D132)", () => {
  const accepted = withNews([], { order_id: "ord_1", after: 4, text: "Accepted" });
  const both = withNews(accepted, { order_id: "ord_2", after: 6, text: "Accepted, too" });
  expect(withNews(both, { order_id: "ord_1", after: 9, text: "On its way" })).toEqual([
    { order_id: "ord_1", after: 4, text: "On its way" },
    { order_id: "ord_2", after: 6, text: "Accepted, too" },
  ]);
});
