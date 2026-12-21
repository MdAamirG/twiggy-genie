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

test("stores only a hash of the token", async () => {
  const token = await api.evalToken();

  expect(JSON.stringify(await api.db.select().from(authTokens))).not.toContain(token);
});

test.each([
  ["not JSON", "{"],
  ["an empty body", ""],
  ["an unknown diet", { ...profile, diet: "carnivore" }],
  ["an unknown allergen", { ...profile, allergens: ["peanut", "moon dust"] }],
  ["an unknown city", { ...profile, city: "Atlantis" }],
  ["a negative budget", { ...profile, budget: -5 }],
])("rejects %s", async (_name, body) => {
  const res = await api.post("/api/eval/token", body);

  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
});
