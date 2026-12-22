import { auditLog, eq, users } from "@twiggy/db";
import { userForToken } from "@twiggy/core";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
const fast = await startApi({ simSpeed: 4 });
afterAll(() => Promise.all([api.stop(), fast.stop()]));

type Order = {
  order_id: string;
  status: string;
  placed_at: string;
  lines: { dish_id: string; quantity: number }[];
  total: number;
  address: string;
  eta_minutes_remaining?: number;
  timeline: { status: string; at: string; reached: boolean }[];
};

const NOON = new Date("2026-12-22T12:00:00+05:30");
const after = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);
const DOSA = "D0001"; // from R001: 10 minutes to cook and 30 to deliver, to the centre of Bengaluru

beforeEach(() => {
  api.clock.now = NOON;
  fast.clock.now = NOON;
});

async function customer(on = api) {
  const { token, succeed, fail } = await on.connectUser();
  return {
    id: (await userForToken(on.db, token))!.id,
    order: async (dish_id = DOSA) => {
      await succeed("add_to_cart", { dish_id });
      const { confirmation_id } = await succeed<{ confirmation_id: string }>("preview_order");
      return (await succeed<{ order_id: string }>("place_order", { confirmation_id })).order_id;
    },
    cart: () => succeed<{ lines: object[] }>("view_cart"),
    track: (order_id?: string) => succeed<Order>("track_order", { order_id }),
    refusedTrack: (args: object = {}) => fail("track_order", args),
    cancel: (order_id: string) => succeed<Order>("cancel_order", { order_id }),
    refusedCancel: (args: object) => fail("cancel_order", args),
  };
}

describe("tracking", () => {
  test("shows the order, its status, the minutes left and when each stage happens", async () => {
    const user = await customer();
    const order_id = await user.order();

    expect(await user.track(order_id)).toEqual({
      order_id,
      status: "PLACED",
      placed_at: NOON.toISOString(),
      restaurant: expect.objectContaining({ id: "R001", name: "Chaat Hub 1" }) as object,
      lines: [{ dish_id: DOSA, name: "Mysore Masala Dosa", quantity: 1, price: 343, line_total: 343 }],
      total: 343,
      address: "Test address, Bengaluru",
      eta_minutes_remaining: 42,
      timeline: [
        { status: "PLACED", at: after(0).toISOString(), reached: true },
        { status: "ACCEPTED", at: after(1).toISOString(), reached: false },
        { status: "PREPARING", at: after(2).toISOString(), reached: false },
        { status: "OUT_FOR_DELIVERY", at: after(12).toISOString(), reached: false },
        { status: "DELIVERED", at: after(42).toISOString(), reached: false },
      ],
    });
  });

  test.each([
    [0.99, "PLACED", 42],
    [1, "ACCEPTED", 41],
    [2, "PREPARING", 40],
    [11.99, "PREPARING", 31],
    [12, "OUT_FOR_DELIVERY", 30],
    [41.99, "OUT_FOR_DELIVERY", 1],
    [42, "DELIVERED", 0],
    [60 * 24, "DELIVERED", 0],
  ])("%d minutes in, it is %s with %d minutes left", async (minutes, status, left) => {
    const user = await customer();
    const order_id = await user.order();
    api.clock.now = after(minutes);
    const order = await user.track(order_id);

    expect(order).toMatchObject({ status, eta_minutes_remaining: left });
    expect(order.timeline.filter((stage) => stage.reached).at(-1)?.status).toBe(status);
  });

  test("at SIM_SPEED 4 every stage comes four times sooner, and the minutes left are real ones", async () => {
    const user = await customer(fast);
    const order_id = await user.order();
    const order = await user.track(order_id);
    expect(order.eta_minutes_remaining).toBe(11); // 42 / 4 = 10.5
    expect(order.timeline.map((stage) => stage.at)).toEqual([0, 0.25, 0.5, 3, 10.5].map((m) => after(m).toISOString()));

    fast.clock.now = after(3);
    expect(await user.track(order_id)).toMatchObject({ status: "OUT_FOR_DELIVERY", eta_minutes_remaining: 8 });
    fast.clock.now = after(10.5);
    expect(await user.track(order_id)).toMatchObject({ status: "DELIVERED", eta_minutes_remaining: 0 });
  });

  test("without an id it is the latest order", async () => {
    const user = await customer();
    const first = await user.order();
    api.clock.now = after(1);
    const second = await user.order("D0005");

    expect((await user.track()).order_id).toBe(second);
    expect((await user.track(first)).order_id).toBe(first);
  });

  test("it shows what was ordered, even if the profile changes later", async () => {
    const user = await customer();
    const order_id = await user.order();
    await api.db.update(users).set({ address_text: "Somewhere else", lat: 0 }).where(eq(users.id, user.id));

    expect(await user.track(order_id)).toMatchObject({ address: "Test address, Bengaluru", eta_minutes_remaining: 42 });
  });
});

test("G-ISO: another user's order is refused like one that doesn't exist, for tracking and cancelling", async () => {
  const [owner, stranger] = [await customer(), await customer()];
  const order_id = await owner.order();

  expect(await stranger.refusedTrack()).toMatchObject({ code: "ORDER_NOT_FOUND" });
  const hidden = [await stranger.refusedTrack({ order_id }), await stranger.refusedCancel({ order_id })];
  const unknown = [await stranger.refusedTrack({ order_id: "ord_x" }), await stranger.refusedCancel({ order_id: "ord_x" })];
  expect(hidden.map((e) => e.code)).toEqual(["ORDER_NOT_FOUND", "ORDER_NOT_FOUND"]);
  expect(hidden.map((e) => e.message.replace(order_id, "ord_x"))).toEqual(unknown.map((e) => e.message));
  expect((await owner.track(order_id)).status).toBe("PLACED");
});

describe("cancelling", () => {
  test.each([0, 1, 2, 11.99])("works %d minutes in, and shows only the stages that happened", async (minutes) => {
    const user = await customer();
    const order_id = await user.order();
    api.clock.now = after(minutes);
    const cancelled = await user.cancel(order_id);

    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled).not.toHaveProperty("eta_minutes_remaining");
    expect(cancelled.timeline.every((stage) => stage.reached)).toBe(true);
    expect(cancelled.timeline.at(-1)).toEqual({ status: "CANCELLED", at: after(minutes).toISOString(), reached: true });
    api.clock.now = after(600);
    expect(await user.track()).toEqual(cancelled);
  });

  test("the stages before it are kept", async () => {
    const user = await customer();
    const order_id = await user.order();
    api.clock.now = after(5);

    expect((await user.cancel(order_id)).timeline.map((stage) => stage.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "CANCELLED",
    ]);
  });

  test.each([
    [12, "OUT_FOR_DELIVERY"],
    [42, "DELIVERED"],
  ])("%d minutes in it is too late, and the order goes on", async (minutes, status) => {
    const user = await customer();
    const order_id = await user.order();
    api.clock.now = after(minutes);

    expect(await user.refusedCancel({ order_id })).toMatchObject({ code: "CANNOT_CANCEL", details: { status } });
    expect((await user.track(order_id)).status).toBe(status);
    const log = await api.db.select().from(auditLog).where(eq(auditLog.user_id, user.id));
    expect(log.map((row) => [row.action, row.reason.split(":")[0]])).toEqual([["cancel_order", "CANNOT_CANCEL"]]);
  });

  test("SIM_SPEED moves the last moment to cancel", async () => {
    const user = await customer(fast);
    const order_id = await user.order();
    fast.clock.now = after(3);

    expect(await user.refusedCancel({ order_id })).toMatchObject({ code: "CANNOT_CANCEL" });
  });

  test("twice returns the same cancelled order, however late the second call is", async () => {
    const user = await customer();
    const order_id = await user.order();
    api.clock.now = after(3);
    const first = await user.cancel(order_id);
    api.clock.now = after(100);

    expect(await user.cancel(order_id)).toEqual(first);
  });

  test("doesn't refill the cart, or touch a new one", async () => {
    const user = await customer();
    const order_id = await user.order();
    await user.cancel(order_id);
    expect((await user.cart()).lines).toEqual([]);

    const second = await user.order("D0005");
    expect((await user.track(second)).status).toBe("PLACED");
    expect((await user.track(order_id)).status).toBe("CANCELLED");
  });

  test("needs an order id", async () => {
    expect(await (await customer()).refusedCancel({})).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  test("the tool is marked destructive, and tracking read-only", async () => {
    const client = await api.connect["SDK v2 client"](await api.evalToken());
    const { tools } = await client.listTools();
    const hints = (name: string) => tools.find((tool) => tool.name === name)?.annotations;

    expect(hints("cancel_order")).toMatchObject({ destructiveHint: true, idempotentHint: true });
    expect(hints("track_order")).toMatchObject({ readOnlyHint: true });
  });
});
