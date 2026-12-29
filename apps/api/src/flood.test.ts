import { DEMO_USERS, deleteIdleUsers, ensureDemoUsers } from "@twiggy/core";
import { auditLog, authTokens, carts, eq, orderPreviews, orders, users } from "@twiggy/db";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const START = new Date("2026-12-22T12:00:00+05:30");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const after = (ms: number) => new Date(START.getTime() + ms);

/** Every test starts in a minute of its own, so that they don't use up each other's limits. */
let minute = 0;
beforeEach(() => {
  api.clock.now = after(++minute * MINUTE);
});

/** What Render sees: Cloudflare names whoever connected, and every proxy adds to the forwarded list. */
const direct = (ip: string) => ({ "cf-connecting-ip": ip, "x-forwarded-for": `${ip}, 10.0.0.1` });
const throughVercel = (ip: string) => ({ "cf-connecting-ip": "76.76.21.9", "x-forwarded-for": `${ip}, 76.76.21.9, 10.0.0.1` });
const forged = (ip: string, claimed: string) => ({ "cf-connecting-ip": ip, "x-forwarded-for": `${claimed}, ${ip}` });

const post = (path: string, headers: Record<string, string>, body: object = {}) =>
  api.app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const wrongLogin = { email: "nobody@example.com", password: "wrong horse" };
/** Refused with 400 before the slow password check, but counted. */
const logIn = (headers: Record<string, string>) => post("/api/auth/login", headers);

async function expectLimited(res: Response, seconds: number) {
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe(String(seconds));
  expect(await res.json()).toMatchObject({ error: { code: "RATE_LIMITED", details: { retry_after_s: seconds } } });
}

describe("G-FLOOD: limits per IP", () => {
  test.each([
    ["test tokens", 300, "/api/eval/token", {}, 200],
    ["logins", 10, "/api/auth/login", wrongLogin, 401],
    // Refused ones count too.
    ["sign-ups", 10, "/api/auth/signup", {}, 400],
  ])("%s: %i a minute", async (_name, limit, path, body, status) => {
    for (let n = 0; n < limit; n++) expect((await post(path, direct("1.1.1.1"), body)).status).toBe(status);
    api.clock.now = new Date(api.clock.now.getTime() + 20_500);
    await expectLimited(await post(path, direct("1.1.1.1"), body), 40);

    expect((await post(path, direct("1.1.1.2"), body)).status).toBe(status);
    api.clock.now = new Date(api.clock.now.getTime() + 39_500);
    expect((await post(path, direct("1.1.1.1"), body)).status).toBe(status);
  });

  test("each has its own count", async () => {
    for (let n = 0; n < 10; n++) await logIn(direct("2.2.2.2"));
    expect((await logIn(direct("2.2.2.2"))).status).toBe(429);
    expect((await post("/api/auth/signup", direct("2.2.2.2"))).status).toBe(400);
    expect((await post("/api/eval/token", direct("2.2.2.2"))).status).toBe(200);
  });

  test("visitors through Vercel don't share a limit, and one visitor has the same limit on both addresses", async () => {
    for (let n = 0; n < 10; n++) expect((await logIn(throughVercel("3.3.3.3"))).status).toBe(400);
    expect((await logIn(throughVercel("3.3.3.3"))).status).toBe(429);
    expect((await logIn(direct("3.3.3.3"))).status).toBe(429);
    expect((await logIn(throughVercel("3.3.3.4"))).status).toBe(400);
  });

  test("50 visitors through one Vercel address can all use their whole limit in the same minute", async () => {
    for (let n = 0; n < 500; n++) expect((await logIn(throughVercel(`6.6.6.${n % 50}`))).status).toBe(400);
    expect((await logIn(throughVercel("6.6.6.0"))).status).toBe(429);
    expect((await logIn(throughVercel("6.6.7.0"))).status).toBe(400);
  });

  test("forging the forwarded address helps only up to a hundred times the limit", async () => {
    for (let n = 0; n < 1000; n++) expect((await logIn(forged("4.4.4.4", `9.9.${n >> 8}.${n & 255}`))).status).toBe(400);
    expect((await logIn(forged("4.4.4.4", "9.9.9.200"))).status).toBe(429);
    expect((await logIn(direct("4.4.4.5"))).status).toBe(400);
  });

  test("a forwarded address that isn't one is ignored", async () => {
    for (let n = 0; n < 10; n++) await logIn(forged("5.5.5.5", `unknown-${n}`));
    expect((await logIn(forged("5.5.5.5", "unknown-x"))).status).toBe(429);
  });

  test("on Vercel, its own header names the visitor, and one that the visitor made up changes nothing", async () => {
    vi.stubEnv("VERCEL", "1");
    const onVercel = (ip: string, claimed?: string) => ({ "x-real-ip": ip, "x-forwarded-for": ip, ...(claimed && { "cf-connecting-ip": claimed }) });
    try {
      for (let n = 0; n < 10; n++) expect((await logIn(onVercel("7.7.7.7", `8.8.8.${n}`))).status).toBe(400);
      expect((await logIn(onVercel("7.7.7.7"))).status).toBe(429);
      expect((await logIn(onVercel("7.7.7.8", "7.7.7.7"))).status).toBe(400);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("G-FLOOD: 300 calls a minute per token", () => {
  test("over MCP and REST together, whatever the IP; another token isn't affected", async () => {
    const [token, other] = [await api.evalToken(), await api.evalToken()];
    const cart = (bearer: string) => api.send("GET", "/api/cart", { bearer });
    const mcp = () =>
      api.app.request("/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
    for (let n = 0; n < 150; n++) {
      expect((await cart(token)).status).toBe(200);
      expect((await mcp()).status).toBe(200);
    }
    await expectLimited(await mcp(), 60);
    await expectLimited(await cart(token), 60);
    expect((await cart(other)).status).toBe(200);

    api.clock.now = new Date(api.clock.now.getTime() + MINUTE);
    expect((await mcp()).status).toBe(200);
  });
});

describe("G-FLOOD: cleanup", () => {
  const remaining = async () => (await api.db.select({ id: users.id }).from(users)).map(({ id }) => id);
  const idOf = async (email: string) => (await api.db.select().from(users).where(eq(users.email, email)))[0]?.id;
  const newest = async (known: string[]) => (await remaining()).find((id) => !known.includes(id))!;

  async function evalUser() {
    const known = await remaining();
    const bearer = await api.evalToken();
    return { bearer, id: await newest(known) };
  }
  const signUp = (email: string) => post("/api/auth/signup", {}, { name: "Asha", city: "Pune", email, password: "correct horse" });

  test("a test user idle for 7 days goes, with everything of theirs", async () => {
    const created = api.clock.now.getTime();
    const { bearer, id } = await evalUser();
    const buy = async () => {
      await api.send("POST", "/api/cart/items", { bearer, body: { dish_id: "D0001" } });
      const res = await api.send("POST", "/api/orders/preview", { bearer });
      return ((await res.json()) as { confirmation_id: string }).confirmation_id;
    };
    expect((await api.send("POST", "/api/orders", { bearer, body: { confirmation_id: await buy() } })).status).toBe(201);
    await buy();
    await api.send("POST", "/api/orders", { bearer, body: { confirmation_id: "cf_x" } });

    await deleteIdleUsers(api.db, new Date(created + 7 * DAY));
    expect(await remaining()).toContain(id);
    await deleteIdleUsers(api.db, new Date(created + 7 * DAY + HOUR + 1));
    expect(await remaining()).not.toContain(id);

    for (const table of [authTokens, carts, orderPreviews, orders]) {
      expect(await api.db.select().from(table).where(eq(table.user_id, id))).toEqual([]);
    }
    // The audit log outlives the user, without naming them.
    expect((await api.db.select().from(auditLog)).filter(({ source }) => source === "rest")).toMatchObject([{ user_id: null }]);
    expect((await api.send("GET", "/api/cart", { bearer })).status).toBe(401);
  });

  test("one who only looks around is active, and is never idle for less than 7 full days", async () => {
    const created = api.clock.now.getTime();
    const { bearer, id } = await evalUser();
    const lookAt = async (time: number) => {
      api.clock.now = new Date(created + time);
      expect((await api.send("POST", "/api/search", { bearer })).status).toBe(200);
    };
    await lookAt(6 * DAY);
    await lookAt(6 * DAY + HOUR - 1);

    await deleteIdleUsers(api.db, new Date(created + 13 * DAY + HOUR - 1));
    expect(await remaining()).toContain(id);
    await deleteIdleUsers(api.db, new Date(created + 13 * DAY + HOUR + 1));
    expect(await remaining()).not.toContain(id);
  });

  test("a guest from Quick start goes after 7 idle days, and stays while they look around", async () => {
    const created = api.clock.now.getTime();
    const email = "guest-1@twiggy.test";
    expect((await signUp(email)).status).toBe(201);
    const cookie = (await post("/api/auth/login", {}, { email, password: "correct horse" })).headers.get("set-cookie")!.split(";")[0]!;
    api.clock.now = new Date(created + 6 * DAY);
    expect((await api.send("GET", "/api/cart", { cookie })).status).toBe(200);

    await deleteIdleUsers(api.db, new Date(created + 13 * DAY));
    expect(await idOf(email)).toBeDefined();
    await deleteIdleUsers(api.db, new Date(created + 13 * DAY + HOUR + 1));
    expect(await idOf(email)).toBeUndefined();
  });

  test("smoke-test accounts go after 24 hours; real accounts and demo users never do", async () => {
    const created = api.clock.now.getTime();
    const keep = ["asha@example.com", "guest-1@example.com", "smoke-1@example.com", "asha@twiggy.test", "xsmoke-1@twiggy.test"];
    await ensureDemoUsers(api.db, api.clock.now);
    for (const email of [...keep, "smoke-1@twiggy.test"]) expect((await signUp(email)).status).toBe(201);

    await deleteIdleUsers(api.db, new Date(created + DAY));
    expect(await idOf("smoke-1@twiggy.test")).toBeDefined();
    await deleteIdleUsers(api.db, new Date(created + DAY + 1));
    expect(await idOf("smoke-1@twiggy.test")).toBeUndefined();

    await deleteIdleUsers(api.db, new Date(created + 1000 * DAY));
    for (const email of [...keep, ...DEMO_USERS.map((user) => user.email)]) expect(await idOf(email), email).toBeDefined();
  });
});

// Last, because these tests move the clock furthest and it should only go forward.
describe("G-FLOOD: messages to Genie", () => {
  /** Refused with 400 before it reaches a model, but counted. */
  const ask = (headers: Record<string, string>) => post("/api/chat", { authorization: `Bearer ${bearer}`, ...headers });
  let bearer: string;
  beforeAll(async () => {
    bearer = await api.evalToken();
  });
  /** From one address, never more than 10 a minute. */
  async function askTimes(times: number, headers: (n: number) => Record<string, string>) {
    for (let n = 0; n < times; n++) {
      if (n % 10 === 0) api.clock.now = new Date(api.clock.now.getTime() + MINUTE);
      expect((await ask(headers(n))).status, `message ${n + 1}`).toBe(400);
    }
  }

  test("10 a minute", async () => {
    for (let n = 0; n < 10; n++) expect((await ask(direct("7.0.0.1"))).status).toBe(400);
    await expectLimited(await ask(direct("7.0.0.1")), 60);
    expect((await ask(direct("7.0.0.2"))).status).toBe(400);
  });

  test("40 a day, and the refusal says in India time when the visitor can go on", async () => {
    api.clock.now = new Date("2027-01-05T16:29:00+05:30");
    await askTimes(40, () => direct("7.0.1.1")); // the first at 4:30 PM
    api.clock.now = new Date("2027-01-05T18:30:00+05:30");
    const res = await ask(direct("7.0.1.1"));
    expect(res.headers.get("retry-after")).toBe(String(22 * 60 * 60));
    const { error } = (await res.json()) as { error: { code: string; message: string } };
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.message).toMatch(/6 January.*4:30\spm/i);

    api.clock.now = new Date("2027-01-06T16:30:00+05:30");
    expect((await ask(direct("7.0.1.1"))).status).toBe(400);
  });

  test("messages refused for coming too fast don't use up the day", async () => {
    api.clock.now = new Date("2027-01-08T12:00:00+05:30");
    for (let n = 0; n < 60; n++) await ask(direct("7.0.2.1"));
    await askTimes(30, () => direct("7.0.2.1"));
    api.clock.now = new Date(api.clock.now.getTime() + MINUTE);
    expect((await ask(direct("7.0.2.1"))).status).toBe(429);
  });

  test("two visitors through Vercel are told apart, and one over the limit doesn't use up the other's share", async () => {
    api.clock.now = new Date("2027-01-10T12:00:00+05:30");
    await askTimes(40, () => throughVercel("7.0.3.1"));
    for (let n = 0; n < 200; n++) {
      if (n % 10 === 0) api.clock.now = new Date(api.clock.now.getTime() + MINUTE);
      expect((await ask(throughVercel("7.0.3.1"))).status).toBe(429);
    }
    await askTimes(40, () => throughVercel("7.0.3.2"));
  });

  test("a forged address gets no further than 25 visitors would", async () => {
    api.clock.now = new Date("2027-01-12T12:00:00+05:30");
    await askTimes(1000, (n) => forged("7.0.4.1", `9.${n % 250}.7.1`));
    api.clock.now = new Date(api.clock.now.getTime() + MINUTE);
    expect((await ask(forged("7.0.4.1", "9.8.8.1"))).status).toBe(429);
    expect((await ask(direct("7.0.4.2"))).status).toBe(400);
  });

  test("nor faster than 25 would", async () => {
    api.clock.now = new Date("2027-01-14T12:00:00+05:30");
    for (let n = 0; n < 250; n++) expect((await ask(forged("7.0.5.1", `9.8.6.${n}`))).status).toBe(400);
    expect((await ask(forged("7.0.5.1", "9.8.5.1"))).status).toBe(429);
  });

  test("a busy day through Vercel locks out nobody else", async () => {
    api.clock.now = new Date("2027-01-16T12:00:00+05:30");
    for (let visitor = 1; visitor <= 24; visitor++) await askTimes(40, () => throughVercel(`7.0.8.${visitor}`));
    api.clock.now = new Date(api.clock.now.getTime() + MINUTE);
    expect((await ask(throughVercel("7.0.8.25"))).status).toBe(400);
  });

  test("the daily limit is a setting", async () => {
    const small = await startApi({ genieDailyLimit: 2 });
    const authorization = `Bearer ${await small.evalToken()}`;
    const statuses = [];
    for (let n = 0; n < 3; n++) {
      const headers = { "content-type": "application/json", authorization, ...direct("7.0.6.1") };
      statuses.push((await small.app.request("/api/chat", { method: "POST", headers, body: "{}" })).status);
    }
    expect(statuses).toEqual([400, 400, 429]);
    await small.stop();
  });

  test("a request without a login is refused before it counts", async () => {
    for (let n = 0; n < 11; n++) expect((await post("/api/chat", direct("7.0.7.1"))).status).toBe(401);
    expect((await ask(direct("7.0.7.1"))).status).toBe(400);
  });
});
