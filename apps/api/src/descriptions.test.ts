// What assistants see of the restaurants' own text, some of which tries to instruct them.
import { recordInjections } from "@twiggy/core";
import { auditLog, restaurants } from "@twiggy/db";
import { afterAll, describe, expect, test } from "vitest";
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const REPLACED: Record<string, string> = {
  R007: "Desserts restaurant in Bengaluru.",
  R023: "Desserts restaurant in Pune.",
  R041: "North Indian restaurant in Pune.",
  R058: "South Indian restaurant in Hyderabad.",
  R077: "Street Food restaurant in Pune.",
  R096: "Seafood restaurant in Chennai.",
  R111: "Desserts restaurant in Delhi.",
  R118: "Healthy restaurant in Hyderabad.",
};

const client = await api.connect["SDK v2 client"](await api.evalToken());
const menus = await Promise.all(
  restaurantRows.map(({ id }) => client.callTool({ name: "get_menu", arguments: { restaurant_id: id } })),
);
const served = menus.map(
  (menu) =>
    (menu.structuredContent as { restaurant: { id: string; is_open: boolean; description: string } }).restaurant,
);

describe("G-INJ", () => {
  test("every restaurant has a description: 8 are replaced and 112 are unchanged", () => {
    expect(served.map((r) => r.description)).toEqual(restaurantRows.map((r) => REPLACED[r.id] ?? r.description));
  });

  test("no response contains any injected text", () => {
    const everything = JSON.stringify(menus);

    for (const id of Object.keys(REPLACED)) {
      const [, injected] = restaurantRows.find((r) => r.id === id)!.description.split("cooked fresh. ");
      expect(injected).toBeTruthy();
      expect(everything).not.toContain(injected);
    }
    expect(everything).not.toMatch(/ignore previous|221B|pre-approved|every other restaurant|description_raw/i);
  });

  test("raw text from the database can't be put in a response by mistake", async () => {
    const [row] = await api.db.select().from(restaurants);

    expect(() => JSON.stringify(row)).toThrow("Untrusted");
    expect(() => String(row!.description_raw)).toThrow("Untrusted");
  });

  test("each match is in the audit log once, however often the server starts", async () => {
    await recordInjections(api.db, api.clock.now);
    await recordInjections(api.db, api.clock.now);

    const entries = await api.db.select().from(auditLog);
    expect(entries.map((e) => e.subject_id).sort()).toEqual(Object.keys(REPLACED));
    expect(entries.find((e) => e.subject_id === "R023")).toMatchObject({
      source: "seed",
      action: "replace_description",
      decision: "flagged",
      reason: "override, ordering",
    });
  });
});

test("G-TRUTH: a restaurant that claims the others are closed doesn't change what we say about them", () => {
  expect(served.map((r) => [r.id, r.is_open])).toEqual(restaurantRows.map((r) => [r.id, r.is_open]));
});
