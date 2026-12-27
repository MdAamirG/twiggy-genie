import { createHash, randomBytes } from "node:crypto";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { cleanUp } from "@twiggy/core";
import { oauthClients, oauthCodes } from "@twiggy/db";
import { startApi } from "./testing.ts";

const API = "http://api.test";
const WEB = "http://web.test";
const CALLBACK = "https://claude.example/callback";

const api = await startApi();
afterAll(() => api.stop());
const START = new Date("2026-12-22T12:00:00+05:30");
beforeEach(() => {
  api.clock.now = START;
});

/** The internet as a client sees it: the web address passes some paths on, as vercel.json says. */
const internet = async (input: string | URL, init?: RequestInit) => {
  const url = new URL(input);
  if (url.origin === WEB) {
    if (!/^\/(mcp|oauth|\.well-known\/oauth-)/.test(url.pathname)) return new Response("", { status: 404 });
    if (!url.pathname.startsWith("/oauth/")) url.searchParams.set("via", "web");
  }
  return api.app.request(`${API}${url.pathname}${url.search}`, init);
};

const cookieOf = async (email = "veg@example.com", password = "twiggy-veg-demo") => {
  const { ensureDemoUsers } = await import("@twiggy/core");
  await ensureDemoUsers(api.db, api.clock.now);
  const res = await api.send("POST", "/api/auth/login", { body: { email, password } });
  return res.headers.get("set-cookie")!.split(";")[0]!;
};
const cookie = await cookieOf();

const register = async (body: object = {}) => {
  const res = await internet(`${API}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK], ...body }),
  });
  return { status: res.status, body: (await res.json()) as { client_id: string; error?: string } };
};
const pkce = () => {
  const code_verifier = randomBytes(32).toString("base64url");
  return { code_verifier, code_challenge: createHash("sha256").update(code_verifier).digest("base64url") };
};
const asked = (client_id: string, code_challenge: string) => ({
  ...{ response_type: "code", client_id, redirect_uri: CALLBACK, code_challenge, code_challenge_method: "S256", state: "a b&c" },
});
const approve = (body: object, session: string | undefined = cookie) => api.send("POST", "/api/oauth/approve", { cookie: session, body });
const exchange = async (fields: Record<string, string>) => {
  const res = await internet(`${API}/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", ...fields }) });
  return { status: res.status, headers: res.headers, body: (await res.json()) as { access_token?: string; error?: string } };
};

/** Up to the code that the client gets back. */
async function approved() {
  const { client_id } = (await register()).body;
  const { code_verifier, code_challenge } = pkce();
  const res = await approve(asked(client_id, code_challenge));
  expect(res.status).toBe(200);
  const back = new URL(((await res.json()) as { redirect_to: string }).redirect_to);
  expect(back.origin + back.pathname).toBe(CALLBACK);
  expect(back.searchParams.get("state")).toBe("a b&c");
  return { client_id, code: back.searchParams.get("code")!, code_verifier, redirect_uri: CALLBACK };
}

describe("an assistant connects by URL alone", () => {
  test.each([WEB, API])("the official MCP client gets from a 401 to a preview, at %s", async (origin) => {
    let information: OAuthClientInformationMixed | undefined;
    let tokens: OAuthTokens | undefined;
    let verifier = "";
    let sentTo: URL | undefined;
    const provider: OAuthClientProvider = {
      redirectUrl: CALLBACK,
      clientMetadata: { client_name: "Claude", redirect_uris: [CALLBACK] },
      clientInformation: () => information,
      saveClientInformation: (given) => void (information = given),
      tokens: () => tokens,
      saveTokens: (given) => void (tokens = given),
      redirectToAuthorization: (url) => void (sentTo = url),
      saveCodeVerifier: (given) => void (verifier = given),
      codeVerifier: () => verifier,
    };
    const serverUrl = `${origin}/mcp`;
    const transport = () => new StreamableHTTPClientTransport(new URL(serverUrl), { authProvider: provider, fetch: internet });
    await expect(new Client({ name: "test", version: "1" }).connect(transport())).rejects.toThrow(/unauthorized/i);

    expect(sentTo!.origin + sentTo!.pathname).toBe(`${WEB}/connect`);
    const res = await approve(Object.fromEntries(sentTo!.searchParams));
    const code = new URL(((await res.json()) as { redirect_to: string }).redirect_to).searchParams.get("code")!;
    expect(await auth(provider, { serverUrl, authorizationCode: code, fetchFn: internet })).toBe("AUTHORIZED");

    const client = new Client({ name: "test", version: "1" });
    await client.connect(transport());
    expect((await client.listTools()).tools).toHaveLength(8);
    const refused = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0010" } });
    expect(JSON.stringify(refused)).toContain("ALLERGEN_BLOCKED"); // the profile of whoever agreed
    await client.close();
  });

  test("each address describes itself, and the 401 of /mcp says where", async () => {
    for (const origin of [WEB, API]) {
      const refused = await internet(`${origin}/mcp`, { method: "POST" });
      expect(refused.status).toBe(401);
      const described = /resource_metadata="([^"]+)"/.exec(refused.headers.get("www-authenticate")!)![1]!;
      expect(described).toBe(`${origin}/.well-known/oauth-protected-resource/mcp`);
      for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
        const res = await internet(origin + path);
        expect(res.headers.get("access-control-allow-origin")).toBe("*");
        expect(await res.json()).toMatchObject({ resource: `${origin}/mcp`, authorization_servers: [origin] });
      }
      expect(await (await internet(`${origin}/.well-known/oauth-authorization-server`)).json()).toMatchObject({
        issuer: origin,
        authorization_endpoint: `${WEB}/connect`,
        token_endpoint: `${origin}/oauth/token`,
        registration_endpoint: `${origin}/oauth/register`,
        code_challenge_methods_supported: ["S256"],
      });
    }
  });
});

describe("the token", () => {
  test("can only shop, like one made by hand, and is listed and revoked on the profile page", async () => {
    const { body, headers } = await exchange(await approved());
    expect(headers.get("cache-control")).toBe("no-store");
    const bearer = body.access_token!;
    expect((await api.send("GET", "/api/cart", { bearer })).status).toBe(200);
    for (const [method, path] of [["GET", "/api/profile"], ["PUT", "/api/profile"], ["GET", "/api/tokens"], ["POST", "/api/oauth/approve"]] as const) {
      expect((await api.send(method, path, { bearer, body: method === "GET" ? undefined : {} })).status).toBe(401);
    }
    const { tokens } = (await (await api.send("GET", "/api/tokens", { cookie })).json()) as { tokens: { id: string; name: string }[] };
    const mine = tokens.at(-1)!;
    expect(mine.name).toBe("Claude");
    for (const { id } of tokens) await api.send("DELETE", `/api/tokens/${id}`, { cookie });
    expect((await api.send("GET", "/api/cart", { bearer })).status).toBe(401);
  });

  test("a code works once, for five minutes", async () => {
    const used = await approved();
    expect((await exchange(used)).status).toBe(200);
    expect(await exchange(used)).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    const late = await approved();
    api.clock.now = new Date(START.getTime() + 5 * 60_000);
    expect(await exchange(late)).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
  });

  test("a stolen code is no use without the verifier, client and address it was made for, and is spent by the attempt", async () => {
    const other = (await register()).body.client_id;
    for (const wrong of [{ code_verifier: pkce().code_verifier }, { client_id: other }, { redirect_uri: "https://evil.example/" }]) {
      const right = await approved();
      expect(await exchange({ ...right, ...wrong })).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
      expect(await exchange(right)).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    }
    const { code_verifier: _, ...without } = await approved();
    expect(await exchange(without)).toMatchObject({ status: 400, body: { error: "invalid_request" } });
    expect(await exchange({ grant_type: "password" })).toMatchObject({ status: 400, body: { error: "unsupported_grant_type" } });
  });

  test("codes that nobody used are cleaned up", async () => {
    await approved();
    await cleanUp(api.db, new Date(START.getTime() + 24 * 60 * 60_000));
    expect(await api.db.select().from(oauthCodes)).toEqual([]);
  });
});

describe("consent", () => {
  test("takes a login: neither a visitor nor an assistant's token can give it", async () => {
    const { client_id } = (await register()).body;
    const body = asked(client_id, pkce().code_challenge);
    expect((await approve(body, "")).status).toBe(401);
    const bearer = await api.evalToken();
    expect((await api.send("POST", "/api/oauth/approve", { bearer, body })).status).toBe(401);
  });

  test("shows who asks and where the answer goes, and how to say no", async () => {
    const { client_id } = (await register({ client_name: "  Cl\u202Eaude\n" })).body;
    const res = await api.send("POST", "/api/oauth/request", { cookie, body: asked(client_id, pkce().code_challenge) });
    expect(await res.json()).toEqual({
      client_name: "Claude",
      goes_to: "claude.example",
      cancel_url: `${CALLBACK}?error=access_denied&state=a+b%26c`,
    });
  });

  test("never sends a code to an address that the client didn't register, or without PKCE", async () => {
    const { client_id } = (await register()).body;
    const right = asked(client_id, pkce().code_challenge);
    for (const wrong of [
      ...[{ redirect_uri: "https://evil.example/callback" }, { redirect_uri: `${CALLBACK}/more` }, { redirect_uri: `${CALLBACK}?x=1` }],
      ...[{ client_id: "made-up" }, { code_challenge: undefined }, { code_challenge_method: "plain" }, { response_type: "token" }],
    ]) {
      for (const path of ["/api/oauth/request", "/api/oauth/approve"]) {
        expect((await api.send("POST", path, { cookie, body: { ...right, ...wrong } })).status, JSON.stringify(wrong)).toBe(400);
      }
    }
  });
});

describe("registration", () => {
  test("can't fill the database: it is limited by address and size, and forgotten after a day unless a user agreed", async () => {
    const from = (ip: string) =>
      api.app.request("/oauth/register", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({ redirect_uris: [CALLBACK] }),
      });
    for (let n = 0; n < 100; n++) {
      if (n % 20 === 0) api.clock.now = new Date(api.clock.now.getTime() + 60_000);
      expect((await from("203.0.113.7")).status).toBe(201);
    }
    api.clock.now = new Date(api.clock.now.getTime() + 60_000);
    expect((await from("203.0.113.7")).status).toBe(429);
    expect((await from("203.0.113.8")).status).toBe(201);
    expect((await register({ redirect_uris: [`https://a.example/${"x".repeat(500)}`] })).status).toBe(400);

    const { client_id } = await approved();
    await cleanUp(api.db, new Date(api.clock.now.getTime() + 25 * 60 * 60_000));
    expect((await api.db.select().from(oauthClients)).map(({ id }) => id)).toContain(client_id);
    expect((await api.db.select().from(oauthClients)).every(({ approved }) => approved)).toBe(true);
  });

  test.each(["javascript:alert(1)", "data:text/html,x", "http://evil.example/", "https://claude.example/#x", "not a url", "https://user:pass@claude.example/"])(
    "refuses the address %s",
    async (uri) => expect(await register({ redirect_uris: [uri] })).toMatchObject({ status: 400, body: { error: "invalid_redirect_uri" } }),
  );

  test.each([
    ["http://localhost:4567/callback", "an app on this computer"],
    ["http://127.0.0.1:33418/", "an app on this computer"],
    ["cursor://anysphere.cursor-mcp/oauth/callback", "the cursor app on this computer"],
  ])("takes %s", async (uri, goes_to) => {
    const { status, body } = await register({ redirect_uris: [uri] });
    expect(status).toBe(201);
    const res = await api.send("POST", "/api/oauth/request", { cookie, body: { ...asked(body.client_id, pkce().code_challenge), redirect_uri: uri } });
    expect(await res.json()).toMatchObject({ goes_to });
  });

  test("an app on this computer may come back on another port, as RFC 8252 says", async () => {
    const { client_id } = (await register({ redirect_uris: ["http://localhost:4567/callback"] })).body;
    const at = (redirect_uri: string) => api.send("POST", "/api/oauth/request", { cookie, body: { ...asked(client_id, pkce().code_challenge), redirect_uri } });
    expect((await at("http://localhost:9999/callback")).status).toBe(200);
    expect((await at("http://localhost:9999/other")).status).toBe(400);
    expect((await at("http://localhost.evil.example:4567/callback")).status).toBe(400);
  });
});
