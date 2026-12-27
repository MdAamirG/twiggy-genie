// Checks the public contract of a running API the way a grader would, and stops at the first failure.
// Usage: pnpm smoke [base-url] [--no-genie]
// On a deployed address it also orders through Genie, which takes 3 requests of the model's free quota. --no-genie leaves that out.
import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

/** Every tool published so far. Names are fixed: add to this list, never edit it. */
const TOOLS = ["get_menu", "search_restaurants", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];

const withGenie = !process.argv.includes("--no-genie");
const base = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? "http://localhost:8787";
const url = (path: string) => new URL(path, base);
const send = (path: string, init?: RequestInit) =>
  fetch(url(path), { ...init, signal: AbortSignal.timeout(90_000) }); // a sleeping free service is slow to wake, and a turn of Genie may take 75 seconds

const sendJson = (method: string, path: string, body?: object, headers: Record<string, string> = {}) =>
  send(path, { method, headers: { "content-type": "application/json", ...headers }, body: body && JSON.stringify(body) });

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
  assert.equal(((await res.json()) as { status: string }).status, "ok"); // a hosted API also names its commit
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

await check("the home page's search returns more restaurants than the tool's 10", async () => {
  const res = await sendJson("POST", "/api/restaurants/search", { veg_only: true }, { authorization: `Bearer ${token}` });
  const text = await res.text();
  assert.equal(res.status, 200, text);
  const { restaurants } = JSON.parse(text) as { restaurants: { city: string; dishes: { veg_type: string; allergens: string[] }[] }[] };
  assert.ok(restaurants.length > 10 && restaurants.length <= 20, String(restaurants.length));
  assert.ok(restaurants.every(({ city, dishes }) => city === "Bengaluru" && dishes.every((d) => d.veg_type === "veg" && !d.allergens.includes("peanut"))));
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

const { order_id: orderId, ...placed } = await check("place_order with it places the order and empties the cart", async () => {
  const placed = await client.callTool({ name: "place_order", arguments: { confirmation_id: confirmation } });
  assert.ok(!placed.isError, JSON.stringify(placed.content));
  const order = placed.structuredContent as { order_id: string; status: string; expected_delivery_at: string; simulation_note?: string };
  assert.equal(order.status, "PLACED");
  const viewed = await client.callTool({ name: "view_cart", arguments: {} });
  assert.deepEqual((viewed.structuredContent as { lines: unknown[] }).lines, []);
  return order;
});

await check("the same confirmation can't place a second order", async () => {
  const again = await client.callTool({ name: "place_order", arguments: { confirmation_id: confirmation } });
  assert.match(JSON.stringify(again.content), /CONFIRMATION_USED/);
});

type Tracked = { order_id: string; status: string; eta_minutes_remaining: number; timeline: { status: string }[]; expected_delivery_at?: string; simulation_note?: string };

await check("track_order finds it as the latest order, with a timeline and the time the preview showed", async () => {
  const result = await client.callTool({ name: "track_order", arguments: {} });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const order = result.structuredContent as Tracked;
  assert.equal(order.order_id, orderId);
  assert.match(order.status, /^(PLACED|ACCEPTED|PREPARING)$/); // moments after placing, at any sensible SIM_SPEED
  const left = order.eta_minutes_remaining;
  assert.ok(left <= eta && left >= eta - 5, `preview said ${eta} minutes, tracking says ${left}`); // a slow network costs a few
  console.log(`      ${left} minutes left, preview said ${eta}. ${order.simulation_note ?? "Real time."}`);
  assert.equal(placed.simulation_note, order.simulation_note);
  assert.equal(placed.expected_delivery_at, order.expected_delivery_at);
  const minutes = (Date.parse(placed.expected_delivery_at) - Date.now()) / 60_000;
  assert.ok(minutes > 0 && (minutes < eta - 5 || !order.simulation_note), `arrives in ${minutes} real minutes`);
  console.log(`      It really arrives at ${placed.expected_delivery_at}, in ${Math.round(minutes)} minutes.`);
  assert.deepEqual(
    order.timeline.map((stage) => stage.status),
    ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"],
  );
});

await check("the order list has it", async () => {
  const res = await send("/api/orders", { headers: { authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200, res.ok ? "" : await res.text());
  const { orders } = (await res.json()) as { orders: Tracked[] };
  assert.deepEqual(orders.map(({ order_id }) => order_id), [orderId]);
});

const watching = await check("the live stream begins with the active order", async () => {
  const res = await send("/api/events", { headers: { authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200, res.ok ? "" : await res.text());
  assert.equal(res.headers.get("content-type"), "text/event-stream");
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let received = "";
  /** Reads on until the stream has said this. */
  const until = async (text: string) => {
    while (!received.includes(text)) {
      const { value, done } = await reader.read();
      assert.ok(!done, `The stream ended without ${text}: ${received}`);
      received += value;
    }
  };
  await until(orderId);
  return { until, ended: async () => (await reader.read()).done };
});

await check("cancel_order cancels it, and cancelling again returns the same order", async () => {
  const cancel = () => client.callTool({ name: "cancel_order", arguments: { order_id: orderId } });
  const first = await cancel();
  assert.ok(!first.isError, JSON.stringify(first.content));
  assert.equal((first.structuredContent as Tracked).status, "CANCELLED");
  assert.deepEqual((await cancel()).structuredContent, first.structuredContent);
});

await check("the stream hears of it, and then ends", async () => {
  await watching.until('"status":"CANCELLED"');
  assert.ok(await watching.ended());
});

await client.close();

await check("REST takes the same token, and gives the same answers and errors", async () => {
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const cart = await send("/api/cart", { headers });
  assert.equal(cart.status, 200);
  assert.deepEqual(((await cart.json()) as { lines: unknown[] }).lines, []);
  const refused = await send("/api/orders/preview", { method: "POST", headers });
  assert.equal(refused.status, 409);
  assert.match(await refused.text(), /CART_EMPTY/);
});

await check("Genie's chat needs a sign-in, and doesn't open a chat that isn't the user's", async () => {
  const say = (headers: Record<string, string>) =>
    send("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ chat_id: crypto.randomUUID(), message: "hi" }),
    });
  assert.equal((await say({})).status, 401);
  const res = await say({ authorization: `Bearer ${token}` });
  assert.equal(res.status, 404);
  assert.match(await res.text(), /CHAT_NOT_FOUND/);
});

await check("the API docs are served", async () => {
  assert.match(await (await send("/api/docs")).text(), /openapi\.json/);
  const { paths } = (await (await send("/api/openapi.json")).json()) as { paths: object };
  assert.ok("/api/orders/preview" in paths);
});

// ---- A real account. Each run leaves one behind; the API deletes it after 24 hours, going by its address.
const account = { email: `smoke-${crypto.randomUUID()}@twiggy.test`, password: crypto.randomUUID() };

await check("sign-up creates an account", async () => {
  const res = await sendJson("POST", "/api/auth/signup", { name: "Smoke test", city: "Pune", allergens: ["nuts"], ...account });
  const body = await res.text();
  assert.equal(res.status, 201, body);
  assert.deepEqual((JSON.parse(body) as { allergens: string[] }).allergens, ["peanut", "tree_nut"]);
});

const cookie = await check("login sets a session cookie that scripts can't read", async () => {
  const res = await sendJson("POST", "/api/auth/login", account);
  assert.equal(res.status, 200, await res.text());
  const [setCookie = ""] = res.headers.getSetCookie();
  for (const attribute of ["HttpOnly", "SameSite=Lax"]) assert.ok(setCookie.includes(attribute), `no ${attribute}`);
  assert.equal(setCookie.includes("Secure"), base.startsWith("https:"), "Secure over HTTPS, and only there");
  return setCookie.split(";")[0]!;
});

const own = await check("the session creates a token for an assistant", async () => {
  const res = await sendJson("POST", "/api/tokens", { name: "Smoke test" }, { cookie });
  assert.equal(res.status, 201);
  return (await res.json()) as { id: string; token: string };
});

await check("that token works on /mcp", async () => {
  const assistant = new Client({ name: "twiggy-smoke", version: "1.0.0" });
  await assistant.connect(
    new StreamableHTTPClientTransport(url("/mcp"), { requestInit: { headers: { authorization: `Bearer ${own.token}` } } }),
  );
  const result = await assistant.callTool({ name: "view_cart", arguments: {} });
  assert.ok(!result.isError, JSON.stringify(result.content));
  await assistant.close();
});

await check("it can't change the profile, and neither can a test token", async () => {
  for (const bearer of [own.token, token]) {
    const res = await sendJson("PUT", "/api/profile", { allergens: [] }, { authorization: `Bearer ${bearer}` });
    assert.equal(res.status, 401);
  }
});

await check("a revoked token is refused at once, and logging out ends the session", async () => {
  assert.equal((await sendJson("DELETE", `/api/tokens/${own.id}`, undefined, { cookie })).status, 204);
  assert.equal((await sendJson("POST", "/mcp", {}, { authorization: `Bearer ${own.token}` })).status, 401);
  assert.equal((await sendJson("POST", "/api/auth/logout", undefined, { cookie })).status, 204);
  assert.equal((await sendJson("GET", "/api/profile", undefined, { cookie })).status, 401);
});

// ---- Genie comes last, so that a busy free model doesn't hide the checks above.
type Chunk = { type: string; delta?: string; data?: { kind?: string }; output?: Tracked; messageMetadata?: { chat_id?: string; turn?: { models: string[] } } };

if (withGenie && base.startsWith("https:")) {
  const say = async (body: object) => {
    const res = await sendJson("POST", "/api/chat", body, { authorization: `Bearer ${token}` });
    assert.equal(res.status, 200, res.ok ? "" : await res.text());
    const events = (await res.text()).split("\n\n").filter((event) => event.startsWith("data: {"));
    const chunks = events.map((event) => JSON.parse(event.slice("data: ".length)) as Chunk);
    return {
      chat_id: chunks[0]!.messageMetadata!.chat_id!,
      models: chunks.flatMap((chunk) => chunk.messageMetadata?.turn?.models ?? []),
      question: chunks.findLast((chunk) => chunk.type === "data-question")?.data,
      stopped: chunks.some((chunk) => chunk.type === "data-retry"),
      text: chunks.flatMap((chunk) => chunk.delta ?? []).join(""),
      outputs: chunks.flatMap((chunk) => chunk.output ?? []),
    };
  };

  const chat_id = await check("Genie previews a dish asked for in the chat, and orders nothing yet", async () => {
    const message = "one masala dosa";
    let turn = await say({ message });
    if (turn.stopped) turn = await say({ message, chat_id: turn.chat_id, retry: true }); // the free models are busy at times
    assert.equal(turn.question?.kind, "consent", `Genie said: ${turn.text || "nothing, because no model answered"}`);
    assert.ok(!turn.outputs.some((output) => output.order_id), "nothing may be ordered before a yes");
    console.log(`      Answered by ${turn.models.join(", ")}.`);
    return turn.chat_id;
  });

  await check("a yes in the chat places that order, and it can be cancelled", async () => {
    const { outputs, text } = await say({ message: "yes", chat_id });
    const order = outputs.find((output) => output.order_id);
    assert.equal(order?.status, "PLACED", text);
    const cancelled = await sendJson("POST", `/api/orders/${order.order_id}/cancel`, undefined, { authorization: `Bearer ${token}` });
    assert.equal(((await cancelled.json()) as Tracked).status, "CANCELLED");
  });
}

console.log("All checks passed");
