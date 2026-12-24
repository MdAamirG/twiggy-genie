import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { eq, orders, restaurants, users } from "@twiggy/db";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const NOON = new Date("2026-12-22T12:00:00+05:30");
const DOSA = "D0001"; // from R001: 10 minutes to cook
beforeEach(() => {
  api.clock.now = NOON;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
});
afterEach(() => vi.useRealTimers());

type Route = { from: object; to: object; approximate: boolean; leaves_at: string; arrives_at: string; now: string };
type Order = { route?: Route; order_id: string; status: string; total: number; other_active_orders?: unknown; timeline: { status: string; reached: boolean }[] };

/** A user with an open stream. `next` waits for an event, and `silent` says that there is none. */
async function watcher() {
  const user = await api.connectUser();
  const order = async (dish_id = DOSA) => {
    await user.succeed("add_to_cart", { dish_id });
    const { confirmation_id } = await user.succeed<{ confirmation_id: string }>("preview_order");
    return (await user.succeed<{ order_id: string }>("place_order", { confirmation_id })).order_id;
  };
  const open = () => api.send("GET", "/api/events", { bearer: user.token });
  const watch = async () => {
    const res = await open();
    expect(res.status).toBe(200);
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    const raw = async () => (await reader.read()).value;
    return {
      res,
      raw,
      close: () => reader.cancel(),
      /** The orders of the next event that has any, by status. Undefined when the stream has ended. */
      next: async () => {
        for (;;) {
          const event = await raw();
          if (event === undefined) return undefined;
          const data = /^data: (.*)$/m.exec(event)?.[1];
          if (data) return (JSON.parse(data) as { orders: Order[] }).orders;
        }
      },
    };
  };
  return { ...user, order, open, watch };
}

async function pass(minutes: number) {
  api.clock.now = new Date(api.clock.now.getTime() + minutes * 60_000);
  await vi.advanceTimersByTimeAsync(minutes * 60_000);
}
const statuses = (orders?: Order[]) => orders?.map(({ status }) => status);

test("starts with the full state of every active order, the same as track_order's", async () => {
  const user = await watcher();
  const first = await user.order();
  await pass(1);
  const second = await user.order("D0005");
  const { res, next, close } = await user.watch();

  expect(res.headers.get("content-type")).toBe("text/event-stream");
  const { other_active_orders: _, ...tracked } = await user.succeed<Order>("track_order", { order_id: second });
  const orders = (await next())!;
  expect(orders.map(({ order_id }) => order_id)).toEqual([second, first]);
  const { route, ...rest } = orders[0]!;
  expect(rest).toEqual(tracked);
  expect(tracked).not.toHaveProperty("route"); // the MCP tools stay as they are (D80)
  await close();
});

test("the route goes from the restaurant to the order's own pin, until the order is delivered (D80)", async () => {
  const user = await watcher();
  const id = await user.order();
  const { next, close } = await user.watch();
  const { route, timeline } = (await next())![0]!;
  const [R001] = await api.db.select().from(restaurants).where(eq(restaurants.id, "R001"));
  const centre = { lat: 12.9716, lng: 77.5946 };
  expect(route).toMatchObject({ from: { lat: R001!.lat, lng: R001!.lng }, to: centre, approximate: true, now: NOON.toISOString() });
  const minute = (status: string) => new Date(NOON.getTime() + (timeline.find((stage) => stage.status === status) as unknown as { minute: number }).minute * 60_000).toISOString();
  expect(route).toMatchObject({ leaves_at: minute("OUT_FOR_DELIVERY"), arrives_at: minute("DELIVERED") });
  await close();

  // Moving the profile's pin doesn't move this order's, but the next one goes there.
  const [{ user_id }] = (await api.db.select({ user_id: orders.user_id }).from(orders).where(eq(orders.id, id))) as [{ user_id: string }];
  await api.db.update(users).set({ lat: 12.98, lng: 77.6 }).where(eq(users.id, user_id));
  await pass(1);
  await user.order();
  const again = await user.watch();
  const [newer, older] = (await again.next())!;
  expect(newer!.route).toMatchObject({ to: { lat: 12.98, lng: 77.6 }, approximate: false });
  expect(older!.route).toMatchObject({ to: centre, approximate: true });
  await again.close();

  // An order from before the map has no pin.
  await api.db.update(orders).set({ lat: null, lng: null }).where(eq(orders.user_id, user_id));
  const last = await user.watch();
  for (const order of (await last.next())!) expect(order).not.toHaveProperty("route");
  await last.close();
});

test("each status comes when it happens, the last one too, and then the stream ends", async () => {
  const user = await watcher();
  await user.order();
  const { next } = await user.watch();

  expect(statuses(await next())).toEqual(["PLACED"]);
  await pass(1);
  expect(statuses(await next())).toEqual(["ACCEPTED"]);
  expect((await user.open()).status).toBe(200);
});

test("the last status is sent before the stream ends, and then there is nothing to watch", async () => {
  const user = await watcher();
  const order_id = await user.order();
  const { eta_minutes_remaining } = await user.succeed<{ eta_minutes_remaining: number }>("track_order", { order_id });
  await pass(eta_minutes_remaining - 1);
  const { next } = await user.watch();

  expect(statuses(await next())).toEqual(["OUT_FOR_DELIVERY"]);
  await pass(1);
  expect(statuses(await next())).toEqual(["DELIVERED"]);
  expect(await next()).toBeUndefined();
  expect((await user.open()).status).toBe(204);
});

test("placing and cancelling over MCP reach an open stream", async () => {
  const user = await watcher();
  const first = await user.order();
  const { next } = await user.watch();
  expect(statuses(await next())).toEqual(["PLACED"]);
  await pass(0.5);

  const second = await user.order();
  expect(statuses(await next())).toEqual(["PLACED", "PLACED"]);
  await user.succeed("cancel_order", { order_id: first });
  expect(statuses(await next())).toEqual(["PLACED", "CANCELLED"]);
  await user.succeed("cancel_order", { order_id: second });
  expect(statuses(await next())).toEqual(["CANCELLED", "CANCELLED"]);
  expect(await next()).toBeUndefined();
});

test("a quiet stream has a heartbeat, ends before Vercel cuts it off, and doesn't read the database meanwhile", async () => {
  const user = await watcher();
  await user.order();
  await pass(3); // cooking: nothing happens for 9 minutes
  const { raw, next } = await user.watch();
  expect(statuses(await next())).toEqual(["PREPARING"]);

  const reads = vi.spyOn(api.db, "select");
  await pass(0.5);
  expect(await raw()).toBe(":\n\n");
  await pass(1.5);
  expect(await next()).toBeUndefined();
  expect(reads).not.toHaveBeenCalled();
  reads.mockRestore();
  expect((await user.open()).status).toBe(200);
});

test("G-ISO, G-AUTH: another user's orders never appear, and nobody watches without a login", async () => {
  const [one, other] = [await watcher(), await watcher()];
  await one.order();
  const { next, close } = await one.watch();
  expect(await next()).toHaveLength(1);

  expect((await other.open()).status).toBe(204);
  await other.order();
  const third = await one.order();
  expect((await next())!.map(({ order_id }) => order_id)).toContain(third);
  await close();
  expect((await api.send("GET", "/api/events")).status).toBe(401);
});
