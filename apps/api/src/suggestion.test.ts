import type { Weather } from "@twiggy/core";
import { dishes, inArray, restaurants } from "@twiggy/db";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "./app.ts";
import { startApi } from "./testing.ts";
import { openMeteo } from "./weather.ts";

const api = await startApi();
afterAll(() => api.stop());

let sky: Weather | undefined;
const app = createApp({
  origins: { api: "http://api.test", web: "http://web.test" },
  ...{ db: api.db, now: () => api.clock.now, enforceOpenHours: false, confirmTtlSeconds: 300, simSpeed: 1, genieDailyLimit: 40, model: () => api.genie.model },
  weather: () => Promise.resolve(sky),
});
const at = (time: string) => (api.clock.now = new Date(`2026-12-22T${time}:00+05:30`));
beforeEach(() => {
  sky = undefined;
});

type Suggestion = { title: string; dishes: string[]; query: string; message: string };
async function suggestionFor(token: string) {
  const res = await app.request("/api/suggestion", { headers: { authorization: `Bearer ${token}` } });
  expect(res.status).toBe(200);
  return ((await res.json()) as { suggestion?: Suggestion }).suggestion;
}

test.each([
  ["08:00", undefined, "Morning in Bengaluru, something South Indian?"],
  ["17:00", { code: 3, temperature: 25 }, "Evening in Bengaluru, some street food?"],
  ["17:00", { code: 63, temperature: 22 }, "Rainy evening in Bengaluru, something hot and spicy?"],
  ["13:00", { code: 0, temperature: 38 }, "Hot afternoon in Bengaluru, something sweet?"], // no healthy restaurant there,
  ["20:00", { code: 0, temperature: 9 }, "Chilly night in Bengaluru, something North Indian?"],
  ["02:00", undefined, "Late night in Bengaluru, some street food?"],
])("at %s with %j: %s", async (time, weather, title) => {
  at(time);
  sky = weather;
  expect((await suggestionFor(await api.evalToken()))?.title).toBe(title);
});

test("only safe dishes, for every diet and city, at every hour and in any weather", async () => {
  const all = await api.db.select().from(dishes);
  for (const city of ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]) {
    const token = await api.evalToken({ city, diet: "jain", allergens: ["peanut", "dairy"] });
    for (const [time, code] of [["08:00", 0], ["13:00", 63], ["21:00", 95]] as const) {
      at(time);
      sky = { code, temperature: 25 };
      const suggestion = await suggestionFor(token);
      const found = await app.request("/api/search", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ query: suggestion!.query }),
      });
      const ids = ((await found.json()) as { restaurants: { dishes: { id: string; name: string }[] }[] }).restaurants.flatMap((r) => r.dishes);
      for (const name of suggestion!.dishes) expect(ids.some((dish) => dish.name.startsWith(name)), `${city}: ${name}`).toBe(true);
      for (const { id } of ids) {
        const dish = all.find((one) => one.id === id)!;
        expect(dish.jain_friendly, id).toBe(true);
        expect(dish.allergens).not.toContain("peanut");
        expect(dish.allergens).not.toContain("dairy");
      }
    }
  }
});

test("none when nothing can be ordered", async () => {
  const token = await api.evalToken({ city: "Pune" });
  const pune = (await api.db.select().from(restaurants)).filter((r) => r.city === "Pune" && r.is_open).map(({ id }) => id);
  await api.db.update(restaurants).set({ is_open: false }).where(inArray(restaurants.id, pune));
  expect(await suggestionFor(token)).toBeUndefined();
  await api.db.update(restaurants).set({ is_open: true }).where(inArray(restaurants.id, pune));
});

const RAIN = { current: { temperature_2m: 21.4, weather_code: 63 } };

test("the weather is asked for once per city and half an hour, by the city's centre", async () => {
  const get = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(RAIN)));
  let now = 0;
  const weather = openMeteo(() => new Date(now), get);
  expect(await Promise.all([weather("Pune"), weather("Pune")])).toEqual([{ code: 63, temperature: 21.4 }, { code: 63, temperature: 21.4 }]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0]![0]).toContain("latitude=18.5204&longitude=73.8567");
  await weather("Delhi");
  now += 31 * 60_000;
  await weather("Pune");
  expect(get).toHaveBeenCalledTimes(3);
});

test("without the weather there is still an answer, and the next try comes after five minutes", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const answers = [() => Promise.reject(new Error("offline")), () => Promise.resolve(Response.json({ error: true })), () => Promise.resolve(Response.json(RAIN))];
  const get = vi.fn<typeof fetch>(() => answers.shift()!());
  let now = 0;
  const weather = openMeteo(() => new Date(now), get);
  expect(await weather("Pune")).toBeUndefined();
  now += 60_000;
  expect(await weather("Pune")).toBeUndefined();
  expect(get).toHaveBeenCalledTimes(1);
  now += 5 * 60_000;
  expect(await weather("Pune")).toBeUndefined();
  now += 6 * 60_000;
  expect(await weather("Pune")).toEqual({ code: 63, temperature: 21.4 });
  log.mockRestore();
});
