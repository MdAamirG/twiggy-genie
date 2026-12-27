import { and, auditLog, dishes, eq, users } from "@twiggy/db";
import { userForToken } from "@twiggy/core";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
const fast = await startApi({ simSpeed: 3 });
const slow = await startApi({ simSpeed: 0.5 });
const demo = await startApi({ simSpeed: 12 }); // as in production
afterAll(() => Promise.all([api.stop(), fast.stop(), slow.stop(), demo.stop()]));

type Order = {
  order_id: string;
  status: string;
  placed_at: string;
  lines: { dish_id: string; quantity: number }[];
  total: number;
  address: string;
  eta_minutes_remaining?: number;
  expected_delivery_at?: string;
  timeline: { status: string; minute: number; reached: boolean; at?: string; expected_at?: string }[];
  simulation_note?: string;
  other_active_orders?: { order_id: string; restaurant: string; status: string }[];
};

const NOON = new Date("2026-12-22T12:00:00+05:30");
const after = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);
const afterSeconds = (seconds: number) => after(seconds / 60);
const DOSA = "D0001"; // from R001, shown as 40 minutes: 10 to cook and 30 to hand over and ride

beforeEach(() => {
  api.clock.now = NOON;
  fast.clock.now = NOON;
  demo.clock.now = NOON;
});

async function customer(on = api) {
  const { token, succeed, fail } = await on.connectUser();
  return {
    id: (await userForToken(on.db, on.clock.now, token))!.id,
    order: async (dish_id = DOSA) => {
      await succeed("add_to_cart", { dish_id });
      const { confirmation_id } = await succeed<{ confirmation_id: string }>("preview_order");
      return (await succeed<{ order_id: string }>("place_order", { confirmation_id })).order_id;
    },
    previewEta: async (dish_id: string) => {
      await succeed("add_to_cart", { dish_id });
      return (await succeed<{ eta_min: number }>("preview_order")).eta_min;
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
      eta_minutes_remaining: 40,
      expected_delivery_at: "2026-12-22T12:40:00+05:30",
      timeline: [
        { status: "PLACED", minute: 0, reached: true, at: NOON.toISOString() },
        { status: "ACCEPTED", minute: 1, reached: false, expected_at: after(1).toISOString() },
        { status: "PREPARING", minute: 2, reached: false, expected_at: after(2).toISOString() },
        { status: "OUT_FOR_DELIVERY", minute: 12, reached: false, expected_at: after(12).toISOString() },
        { status: "DELIVERED", minute: 40, reached: false, expected_at: after(40).toISOString() },
      ],
    });
  });

  test.each([
    [0.99, "PLACED", 40],
    [1, "ACCEPTED", 39],
    [2, "PREPARING", 38],
    [11.99, "PREPARING", 29],
    [12, "OUT_FOR_DELIVERY", 28],
    [39.99, "OUT_FOR_DELIVERY", 1],
    [40, "DELIVERED", 0],
    [60 * 24, "DELIVERED", 0],
  ])("%d minutes in, it is %s with %d minutes left", async (minutes, status, left) => {
    const user = await customer();
    const order_id = await user.order();
    api.clock.now = after(minutes);
    const order = await user.track(order_id);

    expect(order).toMatchObject({ status, eta_minutes_remaining: left });
    expect(order.timeline.filter((stage) => stage.reached).at(-1)?.status).toBe(status);
  });

  test.each([DOSA, "D0002", "D0025"])("%s: the minutes left at placement are those the preview showed, at any speed", async (dish) => {
    for (const on of [api, fast, demo]) {
      const eta = await (await customer(on)).previewEta(dish);
      const user = await customer(on);
      const order_id = await user.order(dish);

      expect((await user.track(order_id)).eta_minutes_remaining).toBe(eta);
    }
  });

  test("at SIM_SPEED 3 the same minutes pass three times sooner, and a note says so", async () => {
    const user = await customer(fast);
    const order_id = await user.order();
    const placed = await user.track(order_id);
    expect(placed.eta_minutes_remaining).toBe(40);
    expect(placed.timeline.map((stage) => stage.minute)).toEqual([0, 1, 2, 12, 40]);
    expect(placed.simulation_note).toContain("3× faster than real time");

    fast.clock.now = after(4);
    expect(await user.track(order_id)).toMatchObject({ status: "OUT_FOR_DELIVERY", eta_minutes_remaining: 28 });
    fast.clock.now = after(13.5);
    const delivered = await user.track(order_id);
    expect(delivered).toMatchObject({ status: "DELIVERED", eta_minutes_remaining: 0 });
    // `at` is the real time a stage happened
    expect(delivered.timeline.map((stage) => stage.at)).toEqual([0, 1 / 3, 2 / 3, 4, 40 / 3].map((m) => after(m).toISOString()));
  });

  test("a simulation slower than real time isn't called faster", async () => {
    const user = await customer(slow);
    const order_id = await user.order();

    expect(await user.track(order_id)).not.toHaveProperty("simulation_note");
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

    expect(await user.track(order_id)).toMatchObject({ address: "Test address, Bengaluru", eta_minutes_remaining: 40 });
  });
});

test("G-ISO: another user's order is refused like one that doesn't exist, for tracking and cancelling", async () => {
  const [owner, stranger] = [await customer(), await customer()];
  const order_id = await owner.order();

  expect(await stranger.refusedTrack()).toMatchObject({ code: "ORDER_NOT_FOUND" });
  const hidden = [await stranger.refusedTrack({ order_id }), await stranger.refusedCancel({ order_id })];
  const unknown = [await stranger.refusedTrack({ order_id: "ord_x" }), await stranger.refusedCancel({ order_id: "ord_x" })];
  expect(hidden.map((e) => e.code)).toEqual(["ORDER_NOT_FOUND", "ORDER_NOT_FOUND"]);
  expect(hidden).toEqual(unknown);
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
    expect(cancelled.timeline.at(-1)).toEqual({
      status: "CANCELLED",
      minute: Math.floor(minutes),
      reached: true,
      at: after(minutes).toISOString(),
    });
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
    [40, "DELIVERED"],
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
    fast.clock.now = after(4);
    expect(await user.refusedCancel({ order_id })).toMatchObject({ code: "CANNOT_CANCEL" });

    fast.clock.now = after(3.99);
    expect((await user.cancel(order_id)).timeline.at(-1)).toMatchObject({ status: "CANCELLED", minute: 11 });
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

  test("an unknown id is refused without copying it into the audit log, whatever its size", async () => {
    const user = await customer();
    await user.refusedCancel({ order_id: "x".repeat(100_000) });
    const [entry] = await api.db.select().from(auditLog).where(eq(auditLog.user_id, user.id));

    expect(entry?.reason).toMatch(/^ORDER_NOT_FOUND: .{1,100}$/);
  });

  test("needs an order id", async () => {
    expect(await (await customer()).refusedCancel({})).toMatchObject({ code: "VALIDATION_ERROR" });
  });

});

describe("other active orders", () => {
  const PUNE = "D0559"; // from R023

  test("are listed, newest first, until they are delivered or cancelled", async () => {
    const user = await customer();
    const first = await user.order();
    expect(await user.track()).not.toHaveProperty("other_active_orders");

    api.clock.now = after(5);
    const second = await user.order(PUNE);
    api.clock.now = after(6);
    const third = await user.order();

    expect((await user.track()).other_active_orders).toEqual([
      { order_id: second, restaurant: "Chaat Point 23", status: "ACCEPTED" },
      { order_id: first, restaurant: "Chaat Hub 1", status: "PREPARING" },
    ]);
    expect((await user.track(first)).other_active_orders?.map((order) => order.order_id)).toEqual([third, second]);

    expect((await user.cancel(second)).other_active_orders?.map((order) => order.order_id)).toEqual([third, first]);
    api.clock.now = after(40);
    expect(await user.track(third)).not.toHaveProperty("other_active_orders");
  });

  test("G-ISO: never include another user's", async () => {
    await (await customer()).order();
    const user = await customer();
    await user.order();
    expect(await user.track()).not.toHaveProperty("other_active_orders");
  });
});

/** D0001 at 12×: 10 seconds until cooking starts, 90 of cooking instead of 50, and 140 to hand over and ride. */
describe("fast deliveries, with time to cancel (D124)", () => {
  test("cooking lasts 90 real seconds, and the rest runs at SIM_SPEED", async () => {
    const user = await customer(demo);
    const order_id = await user.order();
    const placed = await user.track(order_id);
    expect(placed.timeline.map((stage) => stage.minute)).toEqual([0, 1, 2, 12, 40]); // the ETA rule stays as it is
    const times = [0, 5, 10, 100, 240].map((seconds) => afterSeconds(seconds).toISOString());
    expect(placed.timeline.map(({ at, expected_at }) => at ?? expected_at)).toEqual(times);

    demo.clock.now = afterSeconds(240);
    const delivered = await user.track(order_id);
    expect(delivered).toMatchObject({ status: "DELIVERED", eta_minutes_remaining: 0 });
    expect(delivered.timeline.map(({ at }) => at)).toEqual(times);
  });

  test.each([
    [9.999, "ACCEPTED", 39],
    [10, "PREPARING", 38],
    [55, "PREPARING", 33],
    [99.999, "PREPARING", 29],
    [100, "OUT_FOR_DELIVERY", 28],
    [239.999, "OUT_FOR_DELIVERY", 1],
    [240, "DELIVERED", 0],
  ])("%d seconds in, it is %s with %d minutes left", async (seconds, status, left) => {
    const user = await customer(demo);
    const order_id = await user.order();
    demo.clock.now = afterSeconds(seconds);
    expect(await user.track(order_id)).toMatchObject({ status, eta_minutes_remaining: left });
  });

  test("it can be cancelled until those 90 seconds are over", async () => {
    const user = await customer(demo);
    const order_id = await user.order();
    demo.clock.now = afterSeconds(100);
    expect(await user.refusedCancel({ order_id })).toMatchObject({ code: "CANNOT_CANCEL", details: { status: "OUT_FOR_DELIVERY" } });
    demo.clock.now = afterSeconds(99.999);
    expect((await user.cancel(order_id)).timeline.at(-1)).toMatchObject({ status: "CANCELLED", minute: 11 });
  });

  test("a dish that takes longer to cook isn't slowed down", async () => {
    const user = await customer(demo);
    const [slowest] = await demo.db.select().from(dishes).where(and(eq(dishes.restaurant_id, "R001"), eq(dishes.id, "D0005")));
    await demo.db.update(dishes).set({ prep_minutes: 30 }).where(eq(dishes.id, "D0005"));
    const { timeline } = await user.track(await user.order("D0005"));
    await demo.db.update(dishes).set({ prep_minutes: slowest!.prep_minutes }).where(eq(dishes.id, "D0005"));
    expect(timeline[3]).toMatchObject({ status: "OUT_FOR_DELIVERY", expected_at: afterSeconds((32 * 60) / 12).toISOString() });
  });

  test("the note says that cooking runs slower, only when it does", async () => {
    const [quick, medium] = [await customer(demo), await customer(fast)];
    const [at12, at3] = [await quick.track(await quick.order()), await medium.track(await medium.order())];
    expect(at12.simulation_note).toContain("12× faster than real time");
    expect(at12.simulation_note).toContain("90 real seconds");
    expect(at12.simulation_note).not.toContain("_"); // Genie repeats it word for word, so it can't name a field
    expect(at3.simulation_note).not.toContain("90 real seconds");
  });
});

describe("placing and tracking say when the order really arrives", () => {
  type Placed = { order_id: string; placed_at: string; eta_min: number; expected_delivery_at: string; simulation_note?: string };
  async function place(on: typeof api) {
    on.clock.now = NOON;
    const { succeed } = await on.connectUser();
    await succeed("add_to_cart", { dish_id: DOSA });
    const { confirmation_id } = await succeed<{ confirmation_id: string }>("preview_order");
    return { placed: await succeed<Placed>("place_order", { confirmation_id }), track: () => succeed<Order>("track_order") };
  }

  test.each([
    ["real time", api, "2026-12-22T12:40:00+05:30"],
    ["3 times faster", fast, "2026-12-22T12:13:20+05:30"],
    ["half as fast", slow, "2026-12-22T13:20:00+05:30"],
    ["12 times faster, with 90 seconds of cooking", demo, "2026-12-22T12:04:00+05:30"],
  ])("%s, in IST, and it is delivered exactly then", async (_name, on, expected) => {
    const { placed, track } = await place(on);
    expect(placed).toMatchObject({ eta_min: 40, expected_delivery_at: expected });

    on.clock.now = new Date(Date.parse(expected) - 1000);
    expect(await track()).toMatchObject({ status: "OUT_FOR_DELIVERY", expected_delivery_at: expected });
    on.clock.now = new Date(expected);
    expect(await track()).toMatchObject({ status: "DELIVERED", expected_delivery_at: expected });
  });

  test("a cancelled order has no arrival time", async () => {
    const user = await customer();
    expect(await user.cancel(await user.order())).not.toHaveProperty("expected_delivery_at");
    expect(await user.track()).not.toHaveProperty("expected_delivery_at");
  });

  test("with the same simulation note as tracking, and none in real time", async () => {
    const quick = await place(fast);
    expect(quick.placed.simulation_note).toMatch(/3× faster/);
    expect(quick.placed.simulation_note).toBe((await quick.track()).simulation_note);
    expect((await place(api)).placed).not.toHaveProperty("simulation_note");
  });
});
