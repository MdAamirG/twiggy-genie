// Runs the real API in-process on an in-memory database seeded with the real dataset, with a clock tests can move.
import { Client as ClientV2, StreamableHTTPClientTransport as TransportV2 } from "@modelcontextprotocol/client";
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as TransportV1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { openDb, seed } from "@twiggy/db";
import { expect } from "vitest";
import { createApp } from "./app.ts";

const MCP_URL = new URL("http://api.test/mcp");

export async function startApi({ enforceOpenHours = false, simSpeed = 1 } = {}) {
  const conn = await openDb("memory://");
  await conn.migrate();
  await seed(conn.db);

  const clock = { now: new Date("2026-12-22T12:00:00+05:30") };
  const app = createApp({ db: conn.db, now: () => clock.now, enforceOpenHours, confirmTtlSeconds: 300, simSpeed });

  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  /** A browser: `cookie` is what it got from logging in. */
  const send = (method: string, path: string, { cookie, bearer, body }: { cookie?: string; bearer?: string; body?: unknown } = {}) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie && { cookie }), ...(bearer && { authorization: `Bearer ${bearer}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const evalToken = async (profile: object = {}) => {
    const res = await post("/api/eval/token", {
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
      ...profile,
    });
    return ((await res.json()) as { token: string }).token;
  };

  const transportOptions = (token: string) => ({
    fetch: async (url: string | URL, init?: RequestInit) => app.request(url.toString(), init),
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });

  /** MCP clients of each generation we promise to support (D32). */
  const connect = {
    "SDK v1 client": async (token: string) => {
      const client = new ClientV1({ name: "test", version: "1" });
      await client.connect(new TransportV1(MCP_URL, transportOptions(token)));
      return client;
    },
    "SDK v2 client": async (token: string) => {
      const client = new ClientV2({ name: "test", version: "1" });
      await client.connect(new TransportV2(MCP_URL, transportOptions(token)));
      return client;
    },
    "SDK v2 client on the 2026-07-28 protocol": async (token: string) => {
      const client = new ClientV2(
        { name: "test", version: "1" },
        { versionNegotiation: { mode: { pin: "2026-07-28" } } },
      );
      await client.connect(new TransportV2(MCP_URL, transportOptions(token)));
      return client;
    },
  };

  /** A new user with one connected client. `succeed` returns a tool's result; `fail` expects an error and returns it. */
  const connectUser = async (profile: object = {}) => {
    const token = await evalToken(profile);
    const client = await connect["SDK v2 client"](token);
    const call = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: { ...args } });
      return { ...result, text: (result.content as { text: string }[])[0]!.text };
    };
    return {
      token,
      call,
      succeed: async <T>(name: string, args: object = {}) => {
        const { isError, text, structuredContent } = await call(name, args);
        expect(isError, text).toBeFalsy();
        return structuredContent as T;
      },
      fail: async (name: string, args: object = {}) => {
        const { isError, text } = await call(name, args);
        expect(isError, text).toBe(true);
        return (JSON.parse(text) as { error: { code: string; message: string; details?: Record<string, unknown> } }).error;
      },
    };
  };

  return { app, db: conn.db, clock, post, send, evalToken, connect, connectUser, stop: () => conn.close() };
}
