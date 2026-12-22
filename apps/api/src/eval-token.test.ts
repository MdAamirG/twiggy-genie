import { userForToken } from "@twiggy/core";
import { authTokens, users } from "@twiggy/db";
import { afterAll, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const profile = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 };

test("returns a new token for a new user on every call", async () => {
  const first = await api.post("/api/eval/token", profile);
  const second = await api.post("/api/eval/token", profile);

  expect(first.status).toBe(200);
  const a = (await first.json()) as { token: string };
  const b = (await second.json()) as { token: string };
  expect(Object.keys(a)).toEqual(["token"]);
  expect(a.token).not.toBe(b.token);

  const tokens = await api.db.select().from(authTokens);
  expect(new Set(tokens.map((t) => t.user_id)).size).toBe(tokens.length);
});

test("the user has the given profile, a placeholder address, and is marked as a test user", async () => {
  await api.post("/api/eval/token", { diet: "jain", allergens: ["gluten", "soy"], city: "Pune", budget: 321 });

  const user = (await api.db.select().from(users)).find((u) => u.default_budget === 321);
  expect(user).toMatchObject({
    diet: "jain",
    allergens: ["gluten", "soy"],
    city: "Pune",
    address_text: "Test address, Pune",
    is_eval: true,
  });
});

test.each([
  ["common words in any case", { diet: "Vegetarian", allergens: ["Nuts", "Peanuts", "MILK"], city: "bangalore" }, {
    diet: "veg",
    allergens: ["dairy", "peanut", "tree_nut"],
    city: "Bengaluru",
    address_text: "Test address, Bengaluru",
  }],
  ["missing fields", {}, { diet: "nonveg", allergens: [], city: "Bengaluru", default_budget: null }],
  ["null fields", { diet: null, allergens: null, city: null, budget: null }, { diet: "nonveg", city: "Bengaluru" }],
  ["an empty body", "", { diet: "nonveg", allergens: [], city: "Bengaluru", default_budget: null }],
])("accepts %s", async (_name, body, expected) => {
  const res = await api.post("/api/eval/token", body);
  expect(res.status).toBe(200);

  const { token } = (await res.json()) as { token: string };
  expect(await userForToken(api.db, api.clock.now, token)).toMatchObject(expected);
});

test.each([
  ["diet", { diet: "vegan" }, ["veg", "jain", "eggetarian", "nonveg"]],
  ["allergens", { allergens: ["peanut", "moon dust"] }, ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish", "fish"]],
  ["city", { city: "Atlantis" }, ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]],
])("an unknown value for %s is refused with the accepted list", async (field, body, accepted) => {
  const res = await api.post("/api/eval/token", body);

  expect(res.status).toBe(400);
  const { error } = (await res.json()) as { error: { code: string; message: string } };
  expect(error).toMatchObject({
    code: field === "allergens" ? "UNKNOWN_ALLERGEN" : "VALIDATION_ERROR",
    details: { accepted },
  });
  for (const value of accepted) expect(error.message).toContain(value);
});

test("stores only a hash of the token", async () => {
  const token = await api.evalToken();

  expect(JSON.stringify(await api.db.select().from(authTokens))).not.toContain(token);
});

test.each([
  ["not JSON", "{"],
  ["allergens that aren't a list", { ...profile, allergens: "peanut" }],
  ["a budget too large to store", { ...profile, budget: 3_000_000_000 }],
  ["a negative budget", { ...profile, budget: -5 }],
])("rejects %s", async (_name, body) => {
  const res = await api.post("/api/eval/token", body);

  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
});
