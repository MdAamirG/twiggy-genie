import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALLERGEN_WORDS, cleanUp, DEMO_USERS, ensureDemoUsers } from "@twiggy/core";
import { asc, authTokens, dishes, eq, orderItems, orders, restaurants, users } from "@twiggy/db";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { CUISINE_WORDS } from "../../../packages/core/src/query.ts";
import { connectSteps } from "../../web/lib/connect.ts";
import * as web from "../../web/lib/options.ts";
import { SAMPLE_ORDER, WALL } from "../../web/lib/sample-menu.ts";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const NOON = new Date("2026-12-22T12:00:00+05:30");
const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = "correct horse";
beforeEach(() => {
  api.clock.now = NOON;
});

type Json = Record<string, unknown>;
const json = async (res: Response | Promise<Response>) => (await (await res).json()) as Json;
const errorOf = async (res: Response | Promise<Response>) => {
  const response = await res;
  const { error } = (await response.json()) as { error: { code: string; message: string; details?: object } };
  return { status: response.status, ...error };
};

let count = 0;
const newEmail = () => `user${++count}@example.com`;
const signUp = (change: object = {}) =>
  api.send("POST", "/api/auth/signup", {
    body: { name: "Asha", email: newEmail(), password: PASSWORD, city: "Bengaluru", ...change },
  });
const logIn = (email: string, password = PASSWORD) => api.send("POST", "/api/auth/login", { body: { email, password } });
const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0]!;

/** A signed-up user who has logged in. */
async function member(change: object = {}) {
  const email = newEmail();
  expect((await signUp({ email, ...change })).status).toBe(201);
  const cookie = cookieOf(await logIn(email));
  const newToken = async (name = "Claude") =>
    (await json(api.send("POST", "/api/tokens", { cookie, body: { name } }))) as { id: string; name: string; token: string };
  return {
    email,
    cookie,
    newToken,
    profile: () => json(api.send("GET", "/api/profile", { cookie })),
    save: (body: object) => api.send("PUT", "/api/profile", { cookie, body }),
    tokens: () => json(api.send("GET", "/api/tokens", { cookie })) as Promise<{ tokens: Json[] }>,
  };
}
const canShop = async (token: string) =>
  (
    await api.send("POST", "/mcp", { bearer: token, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } })
  ).status !== 401;

test("sign up, log in, create a token, and shop with it on /mcp", async () => {
  const { token } = await (await member()).newToken();
  const client = await api.connect["SDK v2 client"](token);
  await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
  const cart = await client.callTool({ name: "view_cart", arguments: {} });
  expect(cart.structuredContent).toMatchObject({ lines: [{ dish_id: "D0001" }] });

  const preview = await client.callTool({ name: "preview_order", arguments: {} });
  expect(JSON.stringify(preview.content)).toContain("ADDRESS_REQUIRED");
});

describe("errors a form can show", () => {
  const fieldsOf = async (res: Response | Promise<Response>) => {
    const { code, details } = await errorOf(res);
    return { code, ...(details as { fields?: Record<string, string[]> }) };
  };

  test("a sign-up names every field that is wrong, in words a person can use", async () => {
    const change = { name: " ", email: "asha", password: "short", address: "" };
    expect(await fieldsOf(signUp(change))).toEqual({
      code: "VALIDATION_ERROR",
      fields: {
        name: ["Can't be empty"],
        email: ["Enter an email address, such as name@example.com"],
        password: ["Use at least 8 characters"],
        address: ["Can't be empty"],
      },
    });
  });

  test("a sign-up with every kind of mistake returns them all at once", async () => {
    const email = newEmail();
    await signUp({ email });
    const change = { email, password: "short", city: "Atlantis", diet: "vegan", allergens: ["peanut", "kiwi", "mango"] };
    const { code, fields } = await fieldsOf(signUp(change));

    expect(code).toBe("VALIDATION_ERROR");
    expect(fields).toEqual({
      email: [expect.stringMatching(/already.*log in/i)],
      password: ["Use at least 8 characters"],
      city: [expect.stringMatching(/^Unknown city "Atlantis"/)],
      diet: [expect.stringMatching(/^Unknown diet "vegan"/)],
      allergens: [expect.stringMatching(/^Unknown allergen "kiwi", "mango"\./)],
    });
  });

  test("a taken email and an unknown allergy are found together, with nothing else wrong", async () => {
    const email = newEmail();
    await signUp({ email });
    const { code, fields } = await fieldsOf(signUp({ email: ` ${email.toUpperCase()}`, allergens: ["kiwi"] }));

    expect(code).toBe("VALIDATION_ERROR");
    expect(Object.keys(fields!).sort()).toEqual(["allergens", "email"]);
  });

  test("a wrong map pin is found beside other mistakes", async () => {
    const swapped = await fieldsOf(signUp({ password: "short", lat: 77.5946, lng: 12.9716 }));
    expect(Object.keys(swapped.fields!).sort()).toEqual(["lat", "password"]);
    const half = await fieldsOf(signUp({ password: "short", lng: 77 }));
    expect(Object.keys(half.fields!).sort()).toEqual(["lat", "password"]);
  });

  test("a single mistake keeps its own error code", async () => {
    const email = newEmail();
    await signUp({ email });

    expect(await errorOf(signUp({ email }))).toMatchObject({ status: 409, code: "EMAIL_TAKEN" });
    const unknown = await errorOf(signUp({ allergens: ["kiwi"] }));
    expect(unknown).toMatchObject({ status: 400, code: "UNKNOWN_ALLERGEN", message: expect.stringContaining('"kiwi"') as string });
  });

  test("a refused sign-up creates no account", async () => {
    const email = newEmail();
    await signUp({ email, allergens: ["kiwi"] });
    expect(await api.db.select().from(users).where(eq(users.email, email))).toEqual([]);
  });

  test("every city and diet the web form offers is accepted as it is", async () => {
    const choices = [...web.CITIES.map((city) => ({ city })), ...Object.keys(web.DIETS).map((diet) => ({ diet }))];
    for (const choice of choices) expect(await json(signUp(choice))).toMatchObject(choice);
  });

  test("the profile page connects an assistant as the README does", () => {
    const readme = readFileSync(join(import.meta.dirname, "../../../README.md"), "utf8");
    for (const { client, text } of connectSteps("https://twiggy-genie-web-beta.vercel.app/mcp", "<token>")) {
      expect(readme).toContain(`**${client}:**`);
      expect(readme).toContain(text);
    }
  });

  test("the profile page's map knows the same city centres", async () => {
    for (const [city, centre] of Object.entries(web.CITY_CENTRES)) expect(await json(signUp({ city }))).toMatchObject(centre);
  });

  test("the profile page has a box for every allergy we can check", () => {
    expect(Object.keys(web.ALLERGENS).sort()).toEqual(Object.keys(ALLERGEN_WORDS).sort());
  });

  test("the home page has a button for every cuisine", () => {
    expect(web.CUISINES.toSorted()).toEqual(Object.keys(CUISINE_WORDS).sort());
  });

  test("text that is too long says how long it may be", async () => {
    expect(await fieldsOf(signUp({ name: "a".repeat(101), password: "a".repeat(201) }))).toMatchObject({
      fields: { name: ["Use at most 100 characters"], password: ["Use at most 200 characters"] },
    });
  });
});

describe("sign-up", () => {
  test("needs only a name, email, password and city, and returns the profile", async () => {
    const res = await signUp({ email: "  Asha.Rao@Example.COM " });

    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await json(res)).toEqual({
      name: "Asha",
      email: "asha.rao@example.com",
      city: "Bengaluru",
      address: null,
      lat: 12.9716,
      lng: 77.5946,
      diet: "nonveg",
      allergens: [],
      budget: null,
    });
  });

  test("takes the rest of the profile too, in common words", async () => {
    const res = await signUp({ city: "bombay", address: "1 Hill Road", lat: 19.05, lng: 72.83, diet: "Vegetarian", allergens: ["nuts"], budget: 400 });

    expect(await json(res)).toMatchObject({
      ...{ city: "Mumbai", address: "1 Hill Road", lat: 19.05, lng: 72.83 },
      ...{ diet: "veg", allergens: ["peanut", "tree_nut"], budget: 400 },
    });
  });

  test("an email can be used once, whatever its case, even by two sign-ups at once", async () => {
    const email = newEmail();
    const statuses = (await Promise.all([signUp({ email }), signUp({ email: email.toUpperCase() })])).map((res) => res.status);
    expect(statuses.sort()).toEqual([201, 409]);

    const error = await errorOf(signUp({ email: ` ${email}` }));
    expect(error).toMatchObject({ status: 409, code: "EMAIL_TAKEN" });
    expect(error.message).toMatch(/already.*log in/i);
  });

  test.each([
    ["no name", { name: undefined }],
    ["a blank name", { name: "  " }],
    ["no email", { email: undefined }],
    ["something that isn't an email", { email: "asha" }],
    ["no password", { password: undefined }],
    ["a password of 7 characters", { password: "1234567" }],
    ["an enormous password", { password: "x".repeat(201) }],
    ["no city", { city: undefined }],
    ["an unknown city", { city: "Atlantis" }],
    ["an unknown diet", { diet: "vegan" }],
    ["half a map pin", { lat: 12.9 }],
    ["a map pin off the map", { lat: 91, lng: 77 }],
    ["a map pin with lat and lng swapped", { lat: 77.5946, lng: 12.9716 }],
    ["a budget too large to store", { budget: 2_147_483_648 }],
    ["an enormous address", { address: "x".repeat(501) }],
    ["a NUL character", { name: "a\0b" }],
    ["a misspelled field, which might be an allergy", { allergies: ["peanut"] }],
  ])("refuses %s", async (_name, change) => {
    expect(await errorOf(signUp(change))).toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
  });

  test("a password of 8 characters is enough, and is stored only as an argon2id hash", async () => {
    const email = newEmail();
    await signUp({ email, password: "12345678" });
    const [row] = await api.db.select().from(users).where(eq(users.email, email));

    expect(row?.password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(JSON.stringify(row)).not.toContain("12345678");
    expect((await logIn(email, "12345678")).status).toBe(200);
  });

  test("the same password gets a different hash for each user", async () => {
    const emails = [newEmail(), newEmail()];
    for (const email of emails) await signUp({ email });
    const hashes = (await api.db.select().from(users)).filter((u) => emails.includes(u.email!)).map((u) => u.password_hash);

    expect(new Set(hashes).size).toBe(2);
  });
});

describe("sessions", () => {
  test("logging in sets a 30-day cookie that scripts and other sites can't use", async () => {
    const email = newEmail();
    await signUp({ email });
    const res = await logIn(` ${email.toUpperCase()} `);
    const attributes = res.headers.get("set-cookie")!.split("; ").slice(1);

    expect(res.status).toBe(200);
    expect(attributes.sort()).toEqual(["HttpOnly", "Max-Age=2592000", "Path=/", "SameSite=Lax"]);
    expect(await json(res)).toMatchObject({ email });
  });

  test("the cookie is Secure over HTTPS only, because Safari drops a Secure one on http://localhost", async () => {
    const { email } = await member();
    const isSecure = async (path: string, url: string, headers: Record<string, string> = {}) => {
      const res = await api.app.request(url + path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ email, password: PASSWORD }),
      });
      const cookie = res.headers.get("set-cookie")!;
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      return /; Secure/.test(cookie);
    };
    for (const path of ["/api/auth/login", "/api/auth/logout"]) {
      expect(await isSecure(path, "http://localhost:8787")).toBe(false);
      expect(await isSecure(path, "https://api.test")).toBe(true);
      // What Render sees: the visitor's connection was HTTPS, and the last hop to us is HTTP.
      expect(await isSecure(path, "http://api.test", { "x-forwarded-proto": "https" })).toBe(true);
      expect(await isSecure(path, "http://api.test", { "x-forwarded-proto": "https,http" })).toBe(true);
    }
  });

  test("a wrong password and an unknown email get the same answer", async () => {
    const { email } = await member();
    const wrong = await errorOf(logIn(email, "wrong password"));

    expect(wrong).toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
    expect(await errorOf(logIn("nobody@example.com"))).toEqual(wrong);
  });

  test("another site's form can't log a visitor in, because forms can't send JSON", async () => {
    const { email } = await member();
    const res = await api.app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ email, password: PASSWORD }),
    });

    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await errorOf(res)).toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
  });

  test("a session ends after 30 days", async () => {
    const { cookie } = await member();
    api.clock.now = new Date(NOON.getTime() + 30 * DAY - 1);
    expect((await api.send("GET", "/api/profile", { cookie })).status).toBe(200);
    api.clock.now = new Date(NOON.getTime() + 30 * DAY);
    expect((await api.send("GET", "/api/profile", { cookie })).status).toBe(401);
  });

  test("asking who is logged in is never an error, and says how fast the demo runs", async () => {
    const { email, cookie } = await member();
    const ask = async (cookie?: string) => {
      const res = await api.send("GET", "/api/session", { cookie });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      return res.json() as Promise<unknown>;
    };
    expect(await ask(cookie)).toMatchObject({ profile: { email }, sim_speed: 1 });
    expect(await ask()).toEqual({ profile: null, sim_speed: 1 });
    expect(await ask("twiggy_session=made-up")).toEqual({ profile: null, sim_speed: 1 });
  });

  test("logging out ends that session for good, and no other", async () => {
    const { email, cookie } = await member();
    const other = cookieOf(await logIn(email));
    const res = await api.send("POST", "/api/auth/logout", { cookie });

    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/=;.*Max-Age=0/);
    expect((await api.send("GET", "/api/profile", { cookie })).status).toBe(401);
    expect((await api.send("GET", "/api/profile", { cookie: other })).status).toBe(200);
    expect((await api.send("POST", "/api/auth/logout")).status).toBe(204);
  });

  test("only a hash of the session is stored, and answers aren't cached", async () => {
    const { cookie } = await member();
    const stored = JSON.stringify(await api.db.select().from(authTokens));

    expect(stored).not.toContain(cookie.split("=")[1]);
    expect((await api.send("GET", "/api/profile", { cookie })).headers.get("cache-control")).toBe("no-store");
  });
});

describe("the profile", () => {
  test("is saved in common words, and read back", async () => {
    const user = await member();
    const saved = await user.save({ diet: "Eggitarian", allergens: ["Prawns", "MILK"], address: " 4 MG Road ", lat: 12.97, lng: 77.6, budget: 350 });

    expect(saved.status).toBe(200);
    const profile = await json(saved);
    expect(profile).toMatchObject({
      ...{ name: "Asha", diet: "eggetarian", allergens: ["dairy", "shellfish"] },
      ...{ address: "4 MG Road", lat: 12.97, lng: 77.6, budget: 350 },
    });
    expect(await user.profile()).toEqual(profile);
  });

  test("a field left out keeps its value, so that no allergy disappears by accident", async () => {
    const user = await member({ diet: "jain", allergens: ["peanut"], address: "1 Old Street", budget: 300 });
    const before = await user.profile();
    await user.save({ address: "2 New Street" });
    expect(await user.profile()).toEqual({ ...before, address: "2 New Street" });

    expect((await user.save({})).status).toBe(200);
    expect(await user.profile()).toEqual({ ...before, address: "2 New Street" });
  });

  test("null clears the address, pin and budget, and an empty list the allergens", async () => {
    const user = await member({ allergens: ["peanut"], address: "1 Old Street", lat: 12.9, lng: 77.5, budget: 300 });
    await user.save({ address: null, lat: null, lng: null, budget: null, allergens: [] });

    expect(await user.profile()).toMatchObject({ address: null, lat: 12.9716, lng: 77.5946, budget: null, allergens: [] });
  });

  test("moving to another city moves the pin there, unless a new one is given", async () => {
    const user = await member({ lat: 12.9, lng: 77.5 });
    await user.save({ city: "Bangalore" });
    expect(await user.profile()).toMatchObject({ lat: 12.9, lng: 77.5 });
    await user.save({ city: "Pune" });
    expect(await user.profile()).toMatchObject({ city: "Pune", lat: 18.5204, lng: 73.8567 });
    await user.save({ city: "Delhi", lat: 28.6, lng: 77.2 });
    expect(await user.profile()).toMatchObject({ city: "Delhi", lat: 28.6, lng: 77.2 });
  });

  test("a new address in the same city moves the pin to the centre, unless a new one is given", async () => {
    const pin = { lat: 12.9, lng: 77.5 };
    const user = await member({ address: "1 Old Street", ...pin });
    await user.save({ city: "Bengaluru", address: "1 Old Street" });
    expect(await user.profile()).toMatchObject(pin); // the same address keeps it
    await user.save({ address: "2 New Street" });
    expect(await user.profile()).toMatchObject({ address: "2 New Street", lat: 12.9716, lng: 77.5946 });
    await user.save({ address: "3 New Street", ...pin });
    expect(await user.profile()).toMatchObject({ address: "3 New Street", ...pin });
  });

  test("moving to another city clears the old address, unless a new one is given", async () => {
    const user = await member({ address: "1 Hill Road, Bengaluru" });
    await user.save({ city: "Bangalore" });
    expect(await user.profile()).toMatchObject({ address: "1 Hill Road, Bengaluru" });
    await user.save({ city: "Pune" });
    expect(await user.profile()).toMatchObject({ city: "Pune", address: null });
    await user.save({ city: "Delhi", address: "2 Ring Road, Delhi" });
    expect(await user.profile()).toMatchObject({ city: "Delhi", address: "2 Ring Road, Delhi" });
  });

  test("a pin is checked against the city it is for", async () => {
    const user = await member();
    const pune = { lat: 18.6, lng: 73.8 };
    expect(await errorOf(user.save(pune))).toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    expect((await user.save({ city: "Pune", ...pune })).status).toBe(200);
  });

  test.each([
    ["an unknown allergy", { allergens: ["peanut", "kiwi"] }, "UNKNOWN_ALLERGEN"],
    ["null allergens", { allergens: null }, "VALIDATION_ERROR"],
    ["a null diet", { diet: null }, "VALIDATION_ERROR"],
    ["an unknown diet", { diet: "vegan" }, "VALIDATION_ERROR"],
    ["a budget of 0", { budget: 0 }, "VALIDATION_ERROR"],
    ["half a map pin", { lng: 77 }, "VALIDATION_ERROR"],
    ["a misspelled field", { alergens: ["peanut"] }, "VALIDATION_ERROR"],
    ["a new email, which can't be changed here", { email: "new@example.com" }, "VALIDATION_ERROR"],
  ])("refuses %s, and changes nothing", async (_name, change, code) => {
    const user = await member({ allergens: ["soy"] });
    const before = await user.profile();

    expect(await errorOf(user.save({ address: "9 Other Street", ...change }))).toMatchObject({ status: 400, code });
    expect(await user.profile()).toEqual(before);
  });

  test("G-ALG: an allergy saved after a preview stops the order", async () => {
    const user = await member({ address: "1 Hill Road" });
    const client = await api.connect["SDK v2 client"]((await user.newToken()).token);
    await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0003" } });
    const preview = await client.callTool({ name: "preview_order", arguments: {} });
    const { confirmation_id } = preview.structuredContent as { confirmation_id: string };
    await user.save({ allergens: ["wheat"] });

    const placed = await client.callTool({ name: "place_order", arguments: { confirmation_id } });
    expect(JSON.stringify(placed.content)).toContain("CART_BLOCKED");
  });
});

describe("tokens", () => {
  test("a token is shown once, then only listed by name and date", async () => {
    const user = await member();
    const created = await user.newToken("Claude Desktop");
    const listed = { id: created.id, name: "Claude Desktop", created_at: NOON.toISOString() };

    expect(created).toEqual({ ...listed, token: expect.stringMatching(/^.{40,}$/) as string });
    expect(await user.tokens()).toEqual({ tokens: [listed] }); // not the session either
    expect(JSON.stringify(await api.db.select().from(authTokens))).not.toContain(created.token);
  });

  test("G-AUTH: a revoked token stops working at once, and others keep working", async () => {
    const user = await member();
    const [first, second] = [await user.newToken("one"), await user.newToken("two")];
    expect(await canShop(first.token)).toBe(true);
    const revoke = () => api.send("DELETE", `/api/tokens/${first.id}`, { cookie: user.cookie });

    expect((await revoke()).status).toBe(204);
    expect(await canShop(first.token)).toBe(false);
    expect(await canShop(second.token)).toBe(true);
    expect((await user.tokens()).tokens.map((t) => t.name)).toEqual(["two"]);
    expect(await errorOf(revoke())).toMatchObject({ status: 404, code: "TOKEN_NOT_FOUND" });
  });

  test("a token outlives the session that made it", async () => {
    const user = await member();
    const { token } = await user.newToken();
    await api.send("POST", "/api/auth/logout", { cookie: user.cookie });
    api.clock.now = new Date(NOON.getTime() + 60 * DAY);

    expect(await canShop(token)).toBe(true);
  });

  test("G-ISO: another user's token is neither listed nor revocable, like one that doesn't exist", async () => {
    const [owner, stranger] = [await member(), await member()];
    const { id, token } = await owner.newToken();
    const revoke = (which: string) => errorOf(api.send("DELETE", `/api/tokens/${which}`, { cookie: stranger.cookie }));

    expect((await stranger.tokens()).tokens).toEqual([]);
    expect(await revoke(id)).toMatchObject({ status: 404, code: "TOKEN_NOT_FOUND" });
    expect(await revoke("nonsense")).toEqual(await revoke(id));
    expect(await canShop(token)).toBe(true);
  });

  test.each([{}, { name: "" }, { name: "x".repeat(101) }])("needs a short name: %j", async (body) => {
    const { cookie } = await member();

    expect(await errorOf(api.send("POST", "/api/tokens", { cookie, body }))).toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

describe("G-SCOPE: only a login session can edit the profile or manage tokens", () => {
  const ROUTES = [
    ["GET", "/api/profile"],
    ["PUT", "/api/profile"],
    ["POST", "/api/tokens"],
    ["GET", "/api/tokens"],
    ["DELETE", "/api/tokens/6f1c1f0e-2b8f-4c57-9d3c-0f6f1f1b2a3c"],
  ] as const;

  test.each(ROUTES)("%s %s", async (method, path) => {
    const user = await member({ allergens: ["peanut"] });
    const name = user.cookie.split("=")[0];
    const session = user.cookie.split("=")[1]!;
    const { token } = await user.newToken();
    const evalToken = await api.evalToken();
    const body = method === "PUT" ? { allergens: [] } : method === "POST" ? { name: "more" } : undefined;

    for (const attempt of [
      {},
      { bearer: token },
      { bearer: evalToken },
      { bearer: session }, // the session itself counts only as a cookie
      { cookie: `${name}=${token}` },
      { cookie: `${name}=${evalToken}` },
      { cookie: `${name}=made-up` },
    ]) {
      expect(await errorOf(api.send(method, path, { ...attempt, body }))).toMatchObject({ status: 401, code: "UNAUTHORIZED" });
    }
    expect(await user.profile()).toMatchObject({ allergens: ["peanut"] });
    expect((await user.tokens()).tokens).toHaveLength(1);
  });

  test("G-AUTH: /mcp ignores the session cookie", async () => {
    const { cookie } = await member();

    expect((await api.send("POST", "/mcp", { cookie, body: {} })).status).toBe(401);
  });
});

describe("demo users", () => {
  const demoRows = async () => (await api.db.select().from(users)).filter((u) => DEMO_USERS.some((d) => d.email === u.email));

  test("can log in with what the README says, and have an address in different cities", async () => {
    await ensureDemoUsers(api.db, NOON);
    const readme = readFileSync(join(import.meta.dirname, "../../../README.md"), "utf8");
    const profiles = [];
    for (const { email, password } of DEMO_USERS) {
      expect(readme).toContain(`| ${email} | \`${password}\` |`);
      const res = await logIn(email, password);
      expect(res.status).toBe(200);
      profiles.push(await json(res));
    }

    expect(profiles).toMatchObject([
      { diet: "veg", allergens: ["peanut"], address: expect.any(String) as string },
      { diet: "jain", allergens: [], address: expect.any(String) as string },
      { diet: "nonveg", allergens: [], address: expect.any(String) as string },
    ]);
    expect(new Set(profiles.map((p) => p.city)).size).toBe(3);
  });

  test("anyone can change their profiles, and the next start puts them back (D84)", async () => {
    await ensureDemoUsers(api.db, NOON);
    const profiles = async () => (await demoRows()).map(({ last_active_at: _, ...row }) => row).sort((a, b) => a.email!.localeCompare(b.email!));
    const before = await profiles();
    for (const { email, password } of DEMO_USERS) {
      const cookie = cookieOf(await logIn(email, password));
      const res = await api.send("PUT", "/api/profile", { cookie, body: { name: "Me", allergens: ["egg"], budget: null, city: "Pune" } });
      expect(await json(res)).toMatchObject({ name: "Me", allergens: ["egg"], budget: null, city: "Pune", address: null });
    }
    await ensureDemoUsers(api.db, NOON);
    expect(await profiles()).toEqual(before);
  });

  test("the login page offers the same ones", () => {
    const logins = (list: { email: string; password: string }[]) => list.map(({ email, password }) => ({ email, password }));
    expect(logins(web.DEMO_USERS)).toEqual(logins(DEMO_USERS));
  });

  test("the landing page tells the truth about who can have which dish, and about Genie's example", async () => {
    await ensureDemoUsers(api.db, NOON);
    const words = { "has peanuts": "Contains peanut.", "not vegetarian": "Doesn't fit a veg diet.", "not Jain": "Doesn't fit a jain diet." };
    const all = await api.db.select().from(dishes);
    type Menu = { dishes: { id: string; blocked_reason?: string }[] };
    for (const { email, password } of DEMO_USERS) {
      const cookie = cookieOf(await logIn(email, password));
      const menuOf = async (id: string) => (await json(api.send("GET", `/api/restaurants/${id}/menu`, { cookie }))) as Menu;
      for (const { name, not_for } of WALL) {
        const one = all.find((dish) => dish.name.startsWith(name))!;
        const dish = (await menuOf(one.restaurant_id)).dishes.find(({ id }) => id === one.id);
        expect(dish?.blocked_reason, `${name} for ${email}`).toBe(words[not_for?.[email] as keyof typeof words]);
      }
      const refused = WALL.filter(({ not_for }) => not_for?.[email]).length; // enough to show the rule, in a wall that still looks good
      expect(refused).toBe(email === "nonveg@example.com" ? 0 : 3);
      if (email !== DEMO_USERS[0]!.email) continue;
      const { restaurant, dish, request } = SAMPLE_ORDER;
      // The first thing that search finds is what the example shows.
      const found = (await json(api.send("POST", "/api/search", { cookie, body: { query: request } }))) as { restaurants: { dishes: object[] }[] };
      expect(found.restaurants[0]).toMatchObject(restaurant);
      expect(found.restaurants[0]!.dishes[0]).toMatchObject(dish);
    }
  });

  test("the daily cleanup and a restart restore their profiles, but keep their id, password and tokens", async () => {
    await ensureDemoUsers(api.db, NOON);
    const before = await demoRows();
    const { email, password } = DEMO_USERS[0]!;
    const cookie = cookieOf(await logIn(email, password));
    const byEmail = (rows: typeof before) => rows.sort((a, b) => a.email!.localeCompare(b.email!));
    for (const restore of [cleanUp, ensureDemoUsers]) {
      await api.db.update(users).set({ allergens: ["egg"], diet: "nonveg", address_text: null }).where(eq(users.email, email));
      await restore(api.db, NOON);
      expect(byEmail(await demoRows())).toEqual(byEmail(before));
    }
    expect((await api.send("GET", "/api/profile", { cookie })).status).toBe(200);
  });

  describe("G-DEMO: a changed profile doesn't stay for the next visitor", () => {
    const HOUR = 60 * 60 * 1000;
    const { email, password, profile: README } = DEMO_USERS[0]!;
    const CHANGE = { diet: "nonveg", allergens: ["egg"], budget: null };
    const at = (ms: number) => void (api.clock.now = new Date(NOON.getTime() + ms));
    const profile = (cookie: string) => json(api.send("GET", "/api/profile", { cookie }));
    const change = async (cookie: string, body: object = CHANGE) =>
      expect((await api.send("PUT", "/api/profile", { cookie, body })).status).toBe(200);
    async function visitor() {
      await ensureDemoUsers(api.db, NOON);
      return cookieOf(await logIn(email, password));
    }

    test("an hour without a change to it puts it back, but only for demo users", async () => {
      const demo = await visitor();
      const { cookie: own } = await member();
      await change(demo);
      await change(own);
      at(HOUR);
      expect(await profile(demo)).toMatchObject(CHANGE);
      at(HOUR + 1);
      expect(await profile(demo)).toEqual({ ...README, email });
      expect(await profile(own)).toMatchObject(CHANGE);
    });

    test("a change starts the hour again", async () => {
      const demo = await visitor();
      await change(demo);
      at(HOUR);
      await change(demo, { budget: 700 });
      at(2 * HOUR);
      expect(await profile(demo)).toMatchObject({ ...CHANGE, budget: 700 });
      at(2 * HOUR + 1);
      expect(await profile(demo)).toEqual({ ...README, email });
    });

    test("the next visitor's login already shows it as the README does", async () => {
      await change(await visitor());
      at(HOUR + 1);
      expect(await json(logIn(email, password))).toEqual({ ...README, email });
    });

    test("the request that puts it back already goes by it: a peanut dish is refused again", async () => {
      const demo = await visitor();
      await change(demo, { allergens: [] });
      const add = () => api.send("POST", "/api/cart/items", { cookie: demo, body: { dish_id: "D0031" } });
      expect((await add()).status).toBe(200);
      at(HOUR + 1);
      expect(await errorOf(add())).toMatchObject({ status: 409, code: "ALLERGEN_BLOCKED" });
    });
  });

  describe("G-DEMO: their past orders", () => {
    const all = async () => ({
      orders: await api.db.select().from(orders).orderBy(asc(orders.id)),
      items: await api.db.select().from(orderItems).orderBy(asc(orderItems.order_id), asc(orderItems.dish_id)),
    });
    const order = async (cookie: string) => {
      await api.send("POST", "/api/cart/items", { cookie, body: { dish_id: "D0005" } });
      const { confirmation_id } = await json(api.send("POST", "/api/orders/preview", { cookie }));
      return (await json(api.send("POST", "/api/orders", { cookie, body: { confirmation_id } }))).order_id as string;
    };
    const demoCookie = async () => cookieOf(await logIn(DEMO_USERS[0]!.email, DEMO_USERS[0]!.password));

    test("three delivered ones each, safe for them, from an open restaurant in their city, with a dish in common", async () => {
      await ensureDemoUsers(api.db, NOON);
      for (const { email, password } of DEMO_USERS) {
        const [user] = await api.db.select().from(users).where(eq(users.email, email));
        const past = await api.db.select().from(orders).where(eq(orders.user_id, user!.id));
        expect(past).toHaveLength(3);
        expect(new Set(past.map(({ restaurant_id }) => restaurant_id)).size).toBe(1);
        const [restaurant] = await api.db.select().from(restaurants).where(eq(restaurants.id, past[0]!.restaurant_id));
        expect(restaurant).toMatchObject({ city: user!.city, is_open: true });

        const cookie = cookieOf(await logIn(email, password));
        const menu = (await json(api.send("GET", `/api/restaurants/${restaurant!.id}/menu`, { cookie }))) as { dishes: { id: string; safe_for_you: boolean }[] };
        const times = new Map<string, number>();
        for (const { id, total } of past) {
          expect(await json(api.send("GET", `/api/orders/${id}`, { cookie }))).toMatchObject({ status: "DELIVERED", total });
          const lines = await api.db.select().from(orderItems).innerJoin(dishes, eq(dishes.id, orderItems.dish_id)).where(eq(orderItems.order_id, id));
          expect(lines.reduce((sum, { order_items: line }) => sum + line.price * line.quantity, 0)).toBe(total);
          expect(total).toBeLessThanOrEqual(user!.default_budget!);
          for (const line of lines) {
            expect(line.order_items).toMatchObject({ name: line.dishes.name, price: line.dishes.price });
            expect(menu.dishes.find((dish) => dish.id === line.dishes.id)?.safe_for_you, line.dishes.id).toBe(true);
            times.set(line.dishes.id, (times.get(line.dishes.id) ?? 0) + 1);
          }
        }
        expect(Math.max(...times.values())).toBe(3);
      }
    });

    test("a restart puts them back, and changes nothing when they are all there", async () => {
      await ensureDemoUsers(api.db, NOON);
      const before = await all();
      const [first] = before.orders;
      await api.db.delete(orders).where(eq(orders.id, first!.id));
      await api.db.update(orders).set({ total: 1 }).where(eq(orders.id, before.orders[1]!.id));
      for (let n = 0; n < 2; n++) {
        await ensureDemoUsers(api.db, NOON);
        expect(await all()).toEqual(before);
      }
    });

    test("the daily cleanup deletes visitors' orders after 24 hours, but never these, nor an ordinary user's", async () => {
      await cleanUp(api.db, NOON);
      const seeded = await all();
      const demo = await order(await demoCookie());
      const own = await order((await member({ address: "1 Test Road" })).cookie);

      await cleanUp(api.db, new Date(NOON.getTime() + DAY));
      expect((await all()).orders.map(({ id }) => id)).toEqual(expect.arrayContaining([demo, own]));
      for (const later of [DAY + 1, 1000 * DAY]) {
        await cleanUp(api.db, new Date(NOON.getTime() + later));
        const left = await all();
        expect(left.orders.filter(({ id }) => id !== own)).toEqual(seeded.orders);
        expect(left.items.filter(({ order_id }) => order_id !== own)).toEqual(seeded.items);
        expect(left.orders.some(({ id }) => id === own)).toBe(true);
      }
    });
  });

  describe("G-DEMO: a cart, and the allergies said in the chat, don't stay for the next visitor", () => {
    const HOUR = 60 * 60 * 1000;
    const EMPTY = { lines: [], exclusions: [] };
    const FULL = { lines: [{ dish_id: "D0005" }], exclusions: ["egg"] };
    const cart = (cookie: string) => json(api.send("GET", "/api/cart", { cookie }));
    const fill = async (cookie: string) => {
      const res = await api.send("POST", "/api/cart/items", { cookie, body: { dish_id: "D0005", exclude_allergens: ["egg"] } });
      expect(await json(res)).toMatchObject(FULL);
    };
    /** The first demo user and an ordinary one, each with a dish and an allergy in the cart. */
    async function carts() {
      await cleanUp(api.db, NOON);
      const { email, password } = DEMO_USERS[0]!;
      const demo = cookieOf(await logIn(email, password));
      const { cookie: own } = await member();
      await fill(demo);
      await fill(own);
      return { demo, own };
    }

    test("the daily cleanup empties it, whoever used it last, and nobody else's", async () => {
      const { demo, own } = await carts();
      await cleanUp(api.db, NOON);
      expect(await cart(demo)).toMatchObject(EMPTY);
      expect(await cart(own)).toMatchObject(FULL);
    });

    test("so does an hour without a change to it, but only for demo users", async () => {
      const { demo, own } = await carts();
      api.clock.now = new Date(NOON.getTime() + HOUR);
      expect(await cart(demo)).toMatchObject(FULL);
      api.clock.now = new Date(NOON.getTime() + HOUR + 1);
      expect(await cart(demo)).toMatchObject(EMPTY);
      expect(await cart(own)).toMatchObject(FULL);
    });

    test("a change starts the hour again", async () => {
      const { demo } = await carts();
      api.clock.now = new Date(NOON.getTime() + HOUR);
      await api.send("POST", "/api/cart/items", { cookie: demo, body: { dish_id: "D0005", mode: "set", quantity: 2 } });
      api.clock.now = new Date(NOON.getTime() + 2 * HOUR);
      expect(await cart(demo)).toMatchObject({ lines: [{ dish_id: "D0005", quantity: 2 }], exclusions: ["egg"] });
    });
  });
});
