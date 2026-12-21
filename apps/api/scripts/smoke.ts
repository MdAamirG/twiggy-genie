// Checks the public contract of a running API the way a grader would, and stops at the first failure.
// Usage: pnpm smoke [base-url]
import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

/** Every tool published so far. Names are fixed: add to this list, never edit it. */
const TOOLS = ["get_menu"];

const base = process.argv[2] ?? "http://localhost:8787";
const url = (path: string) => new URL(path, base);
const send = (path: string, init?: RequestInit) =>
  fetch(url(path), { ...init, signal: AbortSignal.timeout(60_000) }); // a sleeping free service is slow to wake

async function check<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    const result = await run();
    console.log(`ok    ${name}`);
    return result;
  } catch (error) {
    console.error(`FAIL  ${name}\n${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

console.log(`Checking ${base}`);

await check("GET /health answers ok", async () => {
  const res = await send("/health");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok" });
});

await check("/mcp without a token is refused with 401", async () => {
  const res = await send("/mcp", { method: "POST", body: "{}" });
  assert.equal(res.status, 401);
  assert.match(res.headers.get("www-authenticate") ?? "", /^Bearer/);
});

const token = await check("POST /api/eval/token returns a token", async () => {
  const res = await send("/api/eval/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
  });
  const body = await res.text();
  assert.equal(res.status, 200, body);
  const { token } = JSON.parse(body) as { token?: unknown };
  assert.ok(typeof token === "string" && token.length > 0, body);
  return token;
});

const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });

await check("an MCP client connects with the token", () =>
  client.connect(
    new StreamableHTTPClientTransport(url("/mcp"), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  ),
);

await check(`the tools are ${TOOLS.join(", ")}`, async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [...TOOLS].sort());
});

await check("get_menu R001 returns the restaurant with D0001", async () => {
  const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const menu = result.structuredContent as { restaurant: { id: string }; dishes: { id: string }[] };
  assert.equal(menu.restaurant.id, "R001");
  assert.ok(menu.dishes.some((d) => d.id === "D0001"));
});

await client.close();
console.log("All checks passed");
