import type { Road } from "@twiggy/core";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "./app.ts";
import { osrm } from "./road.ts";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const PATH: [number, number][] = [[77.6, 12.9], [77.61, 12.95], [77.595, 12.972]];
const road = vi.fn<Road>();
const app = createApp({
  origins: { api: "http://api.test", web: "http://web.test" },
  ...{ db: api.db, now: () => api.clock.now, enforceOpenHours: false, confirmTtlSeconds: 300, simSpeed: 1, genieDailyLimit: 40, model: () => api.genie.model },
  road,
});
const NOON = new Date("2026-12-22T12:00:00+05:30");
const at = (minute: number) => (api.clock.now = new Date(NOON.getTime() + minute * 60_000));

beforeEach(() => {
  at(0);
  road.mockReset().mockResolvedValue(PATH);
});

/** Orders D0001: 10 minutes to cook, and the rider leaves after 12. */
async function order(profile: object = {}) {
  const bearer = await api.evalToken(profile);
  const post = (path: string, body: object = {}) => api.send("POST", path, { bearer, body }).then((res) => res.json() as Promise<Record<string, string>>);
  await post("/api/cart/items", { dish_id: "D0001" });
  const { confirmation_id } = await post("/api/orders/preview");
  const { order_id } = await post("/api/orders", { confirmation_id });
  return { id: order_id!, bearer };
}
const pathOf = async (id: string, bearer: string) => {
  const res = await app.request(`/api/orders/${id}/route`, { headers: { authorization: `Bearer ${bearer}` } });
  expect(res.status).toBe(200);
  return ((await res.json()) as { path: unknown }).path;
};

test("the way by road is asked for once, when the rider leaves, and then kept", async () => {
  const { id, bearer } = await order();
  at(11);
  expect(await pathOf(id, bearer)).toEqual([]);
  expect(road).not.toHaveBeenCalled();
  at(12);
  expect(await Promise.all([pathOf(id, bearer), pathOf(id, bearer)])).toEqual([PATH, PATH]);
  at(20);
  expect(await pathOf(id, bearer)).toEqual(PATH);
  at(60);
  expect(await pathOf(id, bearer)).toEqual(PATH);
  expect(road).toHaveBeenCalledTimes(1);
});

test("no road is asked for only once too, and never after the delivery or a cancellation", async () => {
  road.mockResolvedValue(undefined);
  const { id, bearer } = await order();
  at(15);
  expect(await pathOf(id, bearer)).toEqual([]);
  expect(await pathOf(id, bearer)).toEqual([]);
  expect(road).toHaveBeenCalledTimes(1);

  at(0);
  const delivered = await order();
  at(60);
  expect(await pathOf(delivered.id, delivered.bearer)).toEqual([]);
  at(0);
  const cancelled = await order();
  await api.send("POST", `/api/orders/${cancelled.id}/cancel`, { bearer: cancelled.bearer });
  at(15);
  expect(await pathOf(cancelled.id, cancelled.bearer)).toEqual([]);
  expect(road).toHaveBeenCalledTimes(1);
});

test("the map service gets a place about 100 m around the address, never the exact pin", async () => {
  const { id, bearer } = await order();
  at(15);
  await pathOf(id, bearer);
  const [, home] = road.mock.calls[0]!;
  expect(home).toEqual({ lat: 12.972, lng: 77.595 }); // the centre is 12.9716, 77.5946
});

test("another user's order has no route", async () => {
  const { id } = await order();
  at(15);
  const res = await app.request(`/api/orders/${id}/route`, { headers: { authorization: `Bearer ${await api.evalToken()}` } });
  expect(res.status).toBe(404);
  expect(road).not.toHaveBeenCalled();
});

const answer = (coordinates: unknown) => () => Promise.resolve(Response.json({ code: "Ok", routes: [{ geometry: { coordinates } }] }));
const [from, to] = [{ lat: 12.9, lng: 77.6 }, { lat: 12.97, lng: 77.59 }];

test("OSRM is asked with longitude first and a name that says nothing about the user", async () => {
  const get = vi.fn<typeof fetch>(answer(PATH));
  expect(await osrm({ get, apart: 0 })(from, to)).toEqual(PATH);
  const [url, init] = get.mock.calls[0]!;
  expect(url).toBe("https://router.project-osrm.org/route/v1/driving/77.6,12.9;77.59,12.97?overview=full&geometries=geojson");
  expect(init?.headers).toEqual({ "user-agent": "food-delivery-demo" });
});

test.each([
  ["it is offline", () => Promise.reject(new Error("offline"))],
  ["it refuses", () => Promise.resolve(new Response("", { status: 429 }))],
  ["there is no route", () => Promise.resolve(Response.json({ code: "NoRoute" }))],
  ["the points aren't points", answer([["a", 1], [2, 3]])],
  ["there are far too many", answer(Array.from({ length: 5001 }, () => [77, 12]))],
])("no route when %s", async (_, get) => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  expect(await osrm({ get, apart: 0 })(from, to)).toBeUndefined();
  log.mockRestore();
});

test("requests go one after the other, with a pause between them", async () => {
  const times: number[] = [];
  const find = osrm({
    get: () => {
      times.push(performance.now());
      return answer(PATH)();
    },
    apart: 60,
  });
  await Promise.all([find(from, to), find(from, to)]);
  expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(55);
});
