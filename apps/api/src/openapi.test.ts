import { afterAll, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());

type Schema = { type?: string; properties?: Record<string, Schema>; required?: string[]; items?: Schema };
type Content = { content?: { "application/json"?: { schema: Schema }; "text/event-stream"?: object } };
type Operation = {
  summary: string;
  security: Record<string, string[]>[];
  parameters?: { name: string; in: string; required: boolean }[];
  requestBody?: Content;
  responses: Record<string, Content>;
};
type Spec = { openapi: string; paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, object> } };

const spec = (await (await api.app.request("/api/openapi.json")).json()) as Spec;
const documented = Object.entries(spec.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, operation]) => ({ path, method: method.toUpperCase(), operation })),
);

test("every route of the API is documented, and nothing else", () => {
  const served = api.app.routes
    .filter(({ path }) => path.startsWith("/api/") && !["/api/docs", "/api/openapi.json"].includes(path))
    .map(({ method, path }) => `${method} ${path.replaceAll(/:(\w+)/g, "{$1}")}`);

  expect(spec.openapi).toBe("3.1.0");
  expect(documented.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([...new Set(served)].sort());
});

test("path parameters, sign-in and errors are documented", () => {
  for (const { path, operation } of documented) {
    const inPath = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
    expect(operation.parameters?.map((p) => p.name) ?? []).toEqual(inPath);
    expect(operation.summary).toBeTruthy();
    expect(operation.responses).toHaveProperty("default");
  }
  const security = (path: string, method: string) => spec.paths[path]![method]!.security;
  expect(security("/api/cart", "get")).toEqual([{ session: [] }, { bearer: [] }]);
  expect(security("/api/profile", "put")).toEqual([{ session: [] }]);
  expect(security("/api/eval/token", "post")).toEqual([]);
});

test("a body that needs a field says so, and one that doesn't is optional", () => {
  const body = (path: string) => spec.paths[path]!.post!.requestBody as Content & { required: boolean };
  expect(body("/api/orders")).toMatchObject({ required: true, content: { "application/json": { schema: { required: ["confirmation_id"] } } } });
  expect(body("/api/search").required).toBe(false);
  expect(body("/api/groups/{group_id}/items")).toMatchObject({ required: true, content: { "application/json": { schema: { required: ["dish_id", "quantity"] } } } });
  expect(spec.paths["/api/groups/{group_id}/join"]!.post).not.toHaveProperty("requestBody");
  expect(spec.paths["/api/orders/{order_id}/cancel"]!.post).not.toHaveProperty("requestBody");
});

test("real answers have the documented status and fields", async () => {
  const account = { email: "docs@example.com", password: "correct horse" };
  let cookie = "";
  const ids: Record<string, string> = { restaurant_id: "R001" };
  const confirmed: Record<string, unknown> = {};

  async function run(method: string, path: string, body?: object) {
    const res = await api.send(method, path.replaceAll(/\{(\w+)\}/g, (_, name: string) => ids[name]!), { cookie, body });
    cookie ||= res.headers.get("set-cookie")?.split(";")[0] ?? "";
    const { responses } = spec.paths[path]![method.toLowerCase()]!;
    expect(responses, `${method} ${path}`).toHaveProperty(String(res.status));
    const text = await res.text();
    const { content } = responses[res.status]!;
    if (content?.["text/event-stream"]) {
      ids.chat_id = /"chat_id":"([^"]+)"/.exec(text)![1]!;
      return expect(text).toMatch(/^data: /);
    }
    const schema = content?.["application/json"]?.schema;
    if (!schema) return expect(text).toBe("");
    const answer = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(schema.properties!), `${method} ${path}`).toEqual(expect.arrayContaining(Object.keys(answer)));
    expect(Object.keys(answer), `${method} ${path}`).toEqual(expect.arrayContaining(schema.required ?? []));
    Object.assign(confirmed, answer);
  }

  const redirect_uri = "https://claude.example/callback";
  const { client_id } = (await (await api.post("/oauth/register", { redirect_uris: [redirect_uri] })).json()) as { client_id: string };
  const asked = { response_type: "code", client_id, redirect_uri, code_challenge: "x".repeat(43), code_challenge_method: "S256" };
  const calls: [string, string, object?][] = [
    ["POST", "/api/eval/token"],
    ["POST", "/api/auth/signup", { name: "Asha", city: "Bengaluru", address: "1 Hill Road", ...account }],
    ["POST", "/api/auth/login", account],
    ["GET", "/api/session"],
    ["GET", "/api/profile"],
    ["PUT", "/api/profile", { budget: 900 }],
    ["POST", "/api/tokens", { name: "x" }],
    ["GET", "/api/tokens"],
    ["DELETE", "/api/tokens/{id}"],
    ["POST", "/api/oauth/request", asked],
    ["POST", "/api/oauth/approve", asked],
    ["POST", "/api/search"],
    ["POST", "/api/restaurants/search"],
    ["GET", "/api/usual"],
    ["GET", "/api/suggestion"],
    ["GET", "/api/restaurants/{restaurant_id}/menu"],
    ["POST", "/api/cart/items", { dish_id: "D0001" }],
    ["GET", "/api/cart"],
    ["POST", "/api/orders/preview"],
    ["POST", "/api/orders"],
    ["GET", "/api/orders"],
    ["GET", "/api/orders/latest"],
    ["GET", "/api/orders/{order_id}"],
    ["GET", "/api/orders/{order_id}/route"],
    ["GET", "/api/orders/{order_id}/people"],
    ["POST", "/api/orders/{order_id}/cancel"],
    ["GET", "/api/events"], // before the next order, or its stream would go on
    ["POST", "/api/groups", { restaurant_id: "R001" }],
    ["GET", "/api/groups/{group_id}"],
    ["POST", "/api/groups/{group_id}/join"],
    ["POST", "/api/groups/{group_id}/items", { dish_id: "D0001", quantity: 1 }],
    ["POST", "/api/groups/{group_id}/preview"],
    ["POST", "/api/groups/{group_id}/order"],
    ["POST", "/api/chat", { message: "hi" }],
    ["GET", "/api/chat/{chat_id}"],
    ["POST", "/api/auth/logout"],
  ];
  for (const [method, path, body] of calls) {
    ids.id = confirmed.id as string;
    ids.order_id = confirmed.order_id as string;
    ids.group_id = confirmed.group_id as string;
    await run(method, path, ["/api/orders", "/api/groups/{group_id}/order"].includes(path) && method === "POST" ? { confirmation_id: confirmed.confirmation_id } : body);
  }
  expect(calls).toHaveLength(documented.length);
});

test("the docs page loads the specification, and only scripts it can verify", async () => {
  const res = await api.app.request("/api/docs");
  const html = await res.text();

  expect(res.headers.get("content-type")).toMatch(/^text\/html/);
  expect(html).toContain("/api/openapi.json");
  const external = html.match(/<(script|link)[^>]*https:[^>]*>/g)!;
  expect(external).toHaveLength(2);
  for (const tag of external) expect(tag).toMatch(/@\d+\.\d+\.\d+\/.*integrity="sha256-.*crossorigin/);
});
