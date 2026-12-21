// Runs the real API in-process on an in-memory database seeded with the real dataset, with a clock tests can move.
import { Client as ClientV2, StreamableHTTPClientTransport as TransportV2 } from "@modelcontextprotocol/client";
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as TransportV1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { openDb, seed } from "@twiggy/db";
import { createApp } from "./app.ts";

const MCP_URL = new URL("http://api.test/mcp");

export async function startApi({ enforceOpenHours = false } = {}) {
  const conn = await openDb("memory://");
  await conn.migrate();
  await seed(conn.db);

  const clock = { now: new Date("2026-12-22T12:00:00+05:30") };
  const app = createApp({ db: conn.db, now: () => clock.now, enforceOpenHours });

  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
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

  return { app, db: conn.db, clock, post, evalToken, connect, stop: () => conn.close() };
}
