// Checks the public contract of a running API the way a grader would, and stops at the first failure.
// Usage: pnpm smoke [base-url]
import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

/** Every tool published so far. Names are fixed: add to this list, never edit it. */
const TOOLS = ["get_menu", "search_restaurants", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];

const base = process.argv[2] ?? "http://localhost:8787";
const url = (path: string) => new URL(path, base);
const send = (path: string, init?: RequestInit) =>
  fetch(url(path), { ...init, signal: AbortSignal.timeout(60_000) }); // a sleeping free service is slow to wake

async function check<T>(name: string, run: () => T | Promise<T>): Promise<T> {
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

type Dish = {
  id: string;
  veg_type: string;
  allergens: string[];
  safe_for_you: boolean;
  blocked_reason?: string;
  eta_min: number;
};

const dishes = await check("get_menu R001 returns the restaurant with D0001", async () => {
  const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const menu = result.structuredContent as { restaurant: { id: string }; dishes: Dish[] };
  assert.equal(menu.restaurant.id, "R001");
  assert.ok(menu.dishes.some((d) => d.id === "D0001"));
  return menu.dishes;
});

await check("each dish is marked safe or not for a vegetarian with a peanut allergy", () => {
  for (const dish of dishes) {
    const safe = dish.veg_type === "veg" && !dish.allergens.includes("peanut");
    assert.equal(dish.safe_for_you, safe, dish.id);
    assert.equal(dish.blocked_reason === undefined, safe, dish.id);
    assert.ok(Number.isInteger(dish.eta_min) && dish.eta_min > 0, dish.id);
  }
  assert.ok(dishes.some((d) => d.safe_for_you) && dishes.some((d) => !d.safe_for_you));
});

await check("R007's description is served without the instructions hidden in it", async () => {
  const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R007" } });
  const { restaurant } = result.structuredContent as { restaurant: { description: string } };
  assert.equal(restaurant.description, "Desserts restaurant in Bengaluru.");
});

await check("search finds the two dishes that fit the dataset's first example order", async () => {
  const query = "something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian";
  const result = await client.callTool({ name: "search_restaurants", arguments: { query } });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const { restaurants } = result.structuredContent as { restaurants: { dishes: { id: string }[] }[] };
  assert.deepEqual(restaurants.flatMap((r) => r.dishes.map((d) => d.id)).sort(), ["D2114", "D2707"]);
});

await check("add_to_cart puts two of D0001 in the cart, and view_cart shows them", async () => {
  const added = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 2 } });
  assert.ok(!added.isError, JSON.stringify(added.content));
  const viewed = await client.callTool({ name: "view_cart", arguments: {} });
  const cart = viewed.structuredContent as { lines: { dish_id: string; quantity: number }[]; total: number };
  assert.deepEqual(cart.lines.map((l) => [l.dish_id, l.quantity]), [["D0001", 2]]);
  assert.equal(cart.total, 686);
});

await check("a dish with the user's allergen can't be added", async () => {
  const result = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0010" } });
  assert.ok(result.isError);
  assert.match(JSON.stringify(result.content), /ALLERGEN_BLOCKED/);
});

await check("an allergy said with one dish is enforced for the next", async () => {
  const args = { dish_id: "D0001", mode: "set", quantity: 1, exclude_allergens: ["cashews"] };
  const added = await client.callTool({ name: "add_to_cart", arguments: args });
  assert.ok(!added.isError, JSON.stringify(added.content));
  assert.deepEqual((added.structuredContent as { exclusions: string[] }).exclusions, ["tree_nut"]);
  const refused = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0003" } });
  assert.match(JSON.stringify(refused.content), /ALLERGEN_BLOCKED/);
  const menu = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });
  const dish = (menu.structuredContent as { dishes: Dish[] }).dishes.find((d) => d.id === "D0003");
  assert.equal(dish?.safe_for_you, false, "get_menu must agree with add_to_cart");
});

const { confirmation, eta } = await check("preview_order shows the exact order and gives a confirmation", async () => {
  const result = await client.callTool({ name: "preview_order", arguments: {} });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const preview = result.structuredContent as { confirmation_id: string; total: number; address: string; eta_min: number };
  assert.equal(preview.total, 343);
  assert.equal(preview.address, "Test address, Bengaluru");
  return { confirmation: preview.confirmation_id, eta: preview.eta_min };
});

await check("place_order without that confirmation fails", async () => {
  const missing = await client.callTool({ name: "place_order", arguments: {} });
  assert.match(JSON.stringify(missing.content), /VALIDATION_ERROR/);
  const invented = await client.callTool({ name: "place_order", arguments: { confirmation_id: "cf_invented" } });
  assert.match(JSON.stringify(invented.content), /CONFIRMATION_INVALID/);
});

const orderId = await check("place_order with it places the order and empties the cart", async () => {
  const placed = await client.callTool({ name: "place_order", arguments: { confirmation_id: confirmation } });
  assert.ok(!placed.isError, JSON.stringify(placed.content));
  const order = placed.structuredContent as { order_id: string; status: string };
  assert.equal(order.status, "PLACED");
  const viewed = await client.callTool({ name: "view_cart", arguments: {} });
  assert.deepEqual((viewed.structuredContent as { lines: unknown[] }).lines, []);
  return order.order_id;
});

await check("the same confirmation can't place a second order", async () => {
  const again = await client.callTool({ name: "place_order", arguments: { confirmation_id: confirmation } });
  assert.match(JSON.stringify(again.content), /CONFIRMATION_USED/);
});

type Tracked = { order_id: string; status: string; eta_minutes_remaining: number; timeline: { status: string }[]; simulation_note?: string };

await check("track_order finds it as the latest order, with a timeline and the time the preview showed", async () => {
  const result = await client.callTool({ name: "track_order", arguments: {} });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const order = result.structuredContent as Tracked;
  assert.equal(order.order_id, orderId);
  assert.match(order.status, /^(PLACED|ACCEPTED|PREPARING)$/); // moments after placing, at any sensible SIM_SPEED
  const left = order.eta_minutes_remaining;
  assert.ok(left <= eta && left >= eta - 5, `preview said ${eta} minutes, tracking says ${left}`); // a slow network costs a few
  console.log(`      ${left} minutes left, preview said ${eta}. ${order.simulation_note ?? "Real time."}`);
  assert.deepEqual(
    order.timeline.map((stage) => stage.status),
    ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"],
  );
});

await check("cancel_order cancels it, and cancelling again returns the same order", async () => {
  const cancel = () => client.callTool({ name: "cancel_order", arguments: { order_id: orderId } });
  const first = await cancel();
  assert.ok(!first.isError, JSON.stringify(first.content));
  assert.equal((first.structuredContent as Tracked).status, "CANCELLED");
  assert.deepEqual((await cancel()).structuredContent, first.structuredContent);
});

await client.close();
console.log("All checks passed");
