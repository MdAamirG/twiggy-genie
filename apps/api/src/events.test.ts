import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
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

type Order = { order_id: string; status: string; total: number; other_active_orders?: unknown; timeline: { status: string; reached: boolean }[] };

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
  expect(orders[0]).toEqual(tracked);
  await close();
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
