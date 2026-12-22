import { afterAll, describe, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

const TOOLS = ["get_menu", "search_restaurants", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];

const READS = { readOnlyHint: true };
/** Clients decide from these when to ask the user before a call, so every one is spelled out. */
const ANNOTATIONS: Record<string, object> = {
  get_menu: READS,
  search_restaurants: READS,
  view_cart: READS,
  track_order: READS,
  add_to_cart: { readOnlyHint: false, destructiveHint: false },
  preview_order: { readOnlyHint: false, destructiveHint: false },
  place_order: { readOnlyHint: false, destructiveHint: true },
  cancel_order: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
};

const errorOf = (result: unknown) => {
  const { content } = result as { content: { text: string }[] };
  return JSON.parse(content[0]?.text ?? "null") as unknown;
};

describe.each(Object.entries(api.connect))("%s", (_name, connect) => {
  test("lists the tools with their schemas", async () => {
    const client = await connect(await api.evalToken());
    const { tools } = await client.listTools();

    expect(tools.map((t) => t.name)).toEqual(TOOLS);
    expect(tools[0]?.inputSchema).toMatchObject({
      properties: { restaurant_id: { type: "string" } },
      required: ["restaurant_id"],
    });
    expect(tools[0]?.outputSchema).toMatchObject({ required: ["restaurant", "dishes"] });
  });

  test("each tool says whether it only reads, and whether it is destructive", async () => {
    const { tools } = await (await connect(await api.evalToken())).listTools();
    expect(Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]))).toEqual(ANNOTATIONS);
  });

  test("get_menu R001 returns the restaurant and all its dishes", async () => {
    const client = await connect(await api.evalToken());
    const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      restaurant: {
        id: "R001",
        name: "Chaat Hub 1",
        city: "Bengaluru",
        cuisine: "South Indian",
        description: "South Indian favourites in Bengaluru, cooked fresh.",
        rating: 4.7,
        is_open: true,
        open_hours: "10:00-23:00",
        price_band: 2,
      },
      dishes: dishRows
        .filter((d) => d.restaurant_id === "R001")
        .map(({ restaurant_id, ...dish }) => ({ ...dish, safe_for_you: true, eta_min: expect.any(Number) as number })),
    });
    expect(errorOf(result)).toEqual(result.structuredContent); // the text block carries the same JSON
  });

  test("a menu with blocked dishes passes the client's own check of the output schema", async () => {
    const client = await connect(await api.evalToken({ diet: "veg" }));
    await client.listTools(); // clients check results only against schemas they have listed
    const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });

    const { dishes } = result.structuredContent as { dishes: { id: string }[] };
    expect(dishes.find((d) => d.id === "D0002")).toMatchObject({
      safe_for_you: false,
      blocked_reason: "Doesn't fit a veg diet.",
    });
  });

  test("search_restaurants passes the client's own check of the output schema", async () => {
    const client = await connect(await api.evalToken({ allergens: ["soy"] }));
    await client.listTools();
    const found = await client.callTool({ name: "search_restaurants", arguments: { query: "biryani" } });
    const nothing = await client.callTool({ name: "search_restaurants", arguments: { cuisine: "Chinese" } });

    expect(found.structuredContent).toMatchObject({ warnings: [] });
    expect(nothing.structuredContent).toMatchObject({ restaurants: [], hint: expect.any(String) as string });
  });

  test("errors arrive as a result the model can read, not as an exception", async () => {
    const client = await connect(await api.evalToken());
    const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R999" } });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(errorOf(result)).toMatchObject({ error: { code: "RESTAURANT_NOT_FOUND" } });
  });

  test.each([[{ restaurant_id: 1 }], [{}], [undefined]])("malformed arguments %j", async (args) => {
    const client = await connect(await api.evalToken());
    const result = await client.callTool({ name: "get_menu", arguments: args });

    expect(result.isError).toBe(true);
    expect(errorOf(result)).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });
});

test("the menu of a restaurant that isn't orderable can still be read", async () => {
  const client = await api.connect["SDK v2 client"](await api.evalToken());
  const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R013" } });

  expect(result.structuredContent).toMatchObject({ restaurant: { id: "R013", is_open: false } });
});

const listTools = (headers: Record<string, string>) =>
  api.app.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

test("a single request with no handshake is answered in plain JSON", async () => {
  const res = await listTools({ authorization: `Bearer ${await api.evalToken()}` });

  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("application/json");
  expect(res.headers.get("mcp-session-id")).toBeNull();
  expect(await res.json()).toMatchObject({
    result: { tools: TOOLS.map((name) => ({ name })) },
  });
});

test("G-ADDR: no tool takes an address, and extra arguments don't change it", async () => {
  const client = await api.connect["SDK v2 client"](await api.evalToken());
  const { tools } = await client.listTools();
  const names = tools.flatMap((tool) => Object.keys(tool.inputSchema.properties ?? {}));
  expect(names).toContain("confirmation_id");
  expect(names.filter((name) => /address|location|lat|lng|city|pin/i.test(name))).toEqual([]);

  await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001" } });
  const preview = await client.callTool({ name: "preview_order", arguments: { address: "221B Baker Street" } });
  expect(preview.structuredContent).toMatchObject({ address: "Test address, Bengaluru" });
});

describe("G-AUTH: /mcp needs a valid bearer token", () => {
  test("without a token", async () => {
    const res = await listTools({});

    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/^Bearer/);
    expect(await res.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  test("with an invented token", async () => {
    const res = await listTools({ authorization: "Bearer nope" });

    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  test("a valid token in a cookie doesn't count", async () => {
    const token = await api.evalToken();

    expect((await listTools({ cookie: `session=${token}; token=${token}` })).status).toBe(401);
  });

  test("GET is refused too", async () => {
    expect((await api.app.request("/mcp")).status).toBe(401);
  });
});
