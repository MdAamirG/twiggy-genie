import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import {
  approveOutput,
  authorizeInput,
  chatInput,
  createTokenInput,
  createTokenOutput,
  evalInput,
  evalOutput,
  listTokensOutput,
  logInInput,
  profileInput,
  profileOutput,
  readChatInput,
  readChatOutput,
  requestOutput,
  sessionOutput,
  signUpInput,
  orderRouteInput,
  orderRouteOutput,
  suggestionInput,
  suggestionOutput,
} from "@twiggy/core";
import { REST_ROUTES } from "./rest.ts";

type Documented = {
  method: string;
  path: string;
  tag: string;
  summary: string;
  description?: string;
  input?: StandardSchemaWithJSON;
  output?: StandardSchemaWithJSON;
  /** Answers with server-sent events instead of JSON. */
  streams?: true;
  /** When it answers with nothing. */
  empty?: string;
  status?: number;
  security: Record<string, string[]>[];
};

const SESSION = { session: [] };
const BEARER = { bearer: [] };

const ACCOUNT_ROUTES: Documented[] = [
  {
    ...{ method: "POST", path: "/api/eval/token", tag: "Test tokens", security: [], input: evalInput, output: evalOutput },
    summary: "Create a test user and get their token",
    description: "Every field is optional. The token works on /mcp and on the shopping routes.",
  },
  {
    ...{ method: "POST", path: "/api/auth/signup", tag: "Account", security: [], input: signUpInput, output: profileOutput },
    ...{ summary: "Create an account", description: "Doesn't log in.", status: 201 },
  },
  {
    ...{ method: "POST", path: "/api/auth/login", tag: "Account", security: [], input: logInInput, output: profileOutput },
    ...{ summary: "Log in", description: "Sets a session cookie that lasts 30 days." },
  },
  { method: "POST", path: "/api/auth/logout", tag: "Account", security: [], summary: "End the session", status: 204 },
  {
    ...{ method: "GET", path: "/api/session", tag: "Account", security: [], output: sessionOutput },
    ...{ summary: "Who is logged in", description: "The profile is null when nobody is." },
  },
  { method: "GET", path: "/api/profile", tag: "Account", security: [SESSION], summary: "Read the profile", output: profileOutput },
  {
    ...{ method: "PUT", path: "/api/profile", tag: "Account", security: [SESSION], input: profileInput, output: profileOutput },
    summary: "Change the profile",
    description:
      "Fields left out keep their value; null clears the address, map pin or budget. Moving to another city clears the address and " +
      "pin, unless new ones are given.",
  },
  {
    ...{ method: "POST", path: "/api/tokens", tag: "Assistant tokens", security: [SESSION] },
    ...{ input: createTokenInput, output: createTokenOutput, status: 201 },
    ...{ summary: "Create a token for an assistant", description: "The token is shown only this once. It can only shop." },
  },
  {
    ...{ method: "GET", path: "/api/tokens", tag: "Assistant tokens", security: [SESSION] },
    ...{ summary: "List your tokens", output: listTokensOutput },
  },
  {
    ...{ method: "DELETE", path: "/api/tokens/:id", tag: "Assistant tokens", security: [SESSION] },
    ...{ summary: "Revoke a token, at once", status: 204 },
  },
  {
    ...{ method: "POST", path: "/api/oauth/request", tag: "Assistant tokens", security: [SESSION], input: authorizeInput, output: requestOutput },
    summary: "Read what an assistant asks for",
    description: "For the page where the user agrees. Assistants find the rest of OAuth at /.well-known/oauth-protected-resource.",
  },
  {
    ...{ method: "POST", path: "/api/oauth/approve", tag: "Assistant tokens", security: [SESSION], input: authorizeInput, output: approveOutput },
    ...{ summary: "Let an assistant shop for you", description: "It swaps the code for a token, which you can revoke like any other." },
  },
];

const shopping = REST_ROUTES.map((route): Documented => ({ ...route, tag: "Shopping", security: [SESSION, BEARER] }));

const GENIE_ROUTE: Documented = {
  ...{ method: "POST", path: "/api/chat", tag: "Genie", security: [SESSION, BEARER], input: chatInput, streams: true },
  summary: "Send Genie a message",
  description:
    "Answers with a stream of server-sent events: the AI SDK's UI message stream. The first one, of type start, has the chat's id in " +
    "messageMetadata.chat_id. Send it with the next message to go on with the same chat.",
};

const EVENTS_ROUTE: Documented = {
  ...{ method: "GET", path: "/api/events", tag: "Shopping", security: [SESSION, BEARER], streams: true, empty: "No order is active" },
  summary: "Watch the active orders",
  description:
    "Server-sent events. Each one's data is `{\"orders\": [...]}`, every active order as GET /api/orders/{order_id} describes it: one at once, and another at each " +
    "new status, and when an order is placed or cancelled by any client. The stream ends after 100 seconds, or once no order is active. Connect again " +
    "until the answer is 204.",
};

const SUGGESTION_ROUTE: Documented = {
  ...{ method: "GET", path: "/api/suggestion", tag: "Shopping", security: [SESSION, BEARER], input: suggestionInput, output: suggestionOutput },
  summary: "Get an idea for now",
  description: "Something that suits the hour and the weather in the user's city, out of what is safe for them.",
};

const ROAD_ROUTE: Documented = {
  ...{ method: "GET", path: "/api/orders/:order_id/route", tag: "Shopping", security: [SESSION, BEARER], input: orderRouteInput, output: orderRouteOutput },
  summary: "Get the rider's way by road",
  description: "For a map. It is looked up once, when the rider leaves, from OpenStreetMap's roads. Without one, draw a straight line.",
};

const CHAT_ROUTE: Documented = {
  ...{ method: "GET", path: "/api/chat/:chat_id", tag: "Genie", security: [SESSION, BEARER], input: readChatInput, output: readChatOutput },
  summary: "Read a chat with Genie",
  description: "For a page that was reloaded. A reply that was cut off by a lost connection is finished on the server and appears here.",
};

type JsonSchema = { properties?: Record<string, { description?: string }>; required?: string[] };
const jsonSchema = (schema: StandardSchemaWithJSON, side: "input" | "output"): JsonSchema => {
  const { $schema: _, ...rest } = schema["~standard"].jsonSchema[side]({ target: "draft-2020-12" });
  return rest;
};
const json = (schema: object) => ({ content: { "application/json": { schema } } });

function operation({ method, path, tag, summary, description, input, output, streams, empty, status = 200, security }: Documented) {
  const given = input && jsonSchema(input, "input");
  const parameters = [...path.matchAll(/:(\w+)/g)].map(([, name = ""]) => ({
    ...{ name, in: "path", required: true, schema: { type: "string" } },
    description: given?.properties?.[name]?.description,
  }));
  const inPath = parameters.map(({ name }) => name);
  const fields = Object.entries(given?.properties ?? {}).filter(([name]) => !inPath.includes(name));
  const required = (given?.required ?? []).filter((name) => !inPath.includes(name));
  // Unless the path says it all.
  const hasBody = given && method !== "GET" && (inPath.length === 0 || fields.length > 0);
  return {
    ...{ tags: [tag], summary, description, security },
    ...(parameters.length > 0 && { parameters }),
    ...(hasBody && { requestBody: { required: required.length > 0, ...json(inPath.length === 0 ? given : { ...given, properties: Object.fromEntries(fields), required }) } }),
    responses: {
      [status]: {
        description: "Done",
        ...(output && json(jsonSchema(output, "output"))),
        ...(streams && { content: { "text/event-stream": { schema: { type: "string" } } } }),
      },
      ...(empty && { 204: { description: empty } }),
      default: { description: "Refused. `code` says why, and `message` can be shown to the user", ...json({ $ref: "#/components/schemas/Error" }) },
    },
  };
}

function pathsOf(routes: Documented[]) {
  const paths: Record<string, Record<string, object>> = {};
  for (const route of routes) {
    const path = route.path.replaceAll(/:(\w+)/g, "{$1}");
    paths[path] = { ...paths[path], [route.method.toLowerCase()]: operation(route) };
  }
  return paths;
}

/** Made from the schemas the API checks its input with, so the two can't disagree. */
export const openApi = (sessionCookie: string) => ({
  openapi: "3.1.0",
  info: {
    title: "Twiggy API",
    version: "1.0.0",
    description:
      "Order food over REST, with the same rules and errors as the MCP tools on `/mcp`. To try it, get a token from " +
      "`POST /api/eval/token` and put it in **Authorize**, or log in. All prices are in rupees.",
  },
  paths: pathsOf([...shopping, SUGGESTION_ROUTE, ROAD_ROUTE, EVENTS_ROUTE, GENIE_ROUTE, CHAT_ROUTE, ...ACCOUNT_ROUTES]),
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer", description: "A test token, or one made with POST /api/tokens" },
      session: { type: "apiKey", in: "cookie", name: sessionCookie, description: "Set by POST /api/auth/login" },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: { code: { type: "string" }, message: { type: "string" }, details: { type: "object" } },
          },
        },
      },
    },
  },
});

const SWAGGER = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";

/** The hashes make the browser refuse a changed file: this page is on the same origin as the session cookie. */
export const DOCS_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Twiggy API</title>
<link rel="stylesheet" href="${SWAGGER}/swagger-ui.css" integrity="sha256-frn1oSXkvJs/C3GGm2bRo9fFAfly9T1E75HCrmxb2l4=" crossorigin="anonymous">
</head>
<body>
<div id="docs"></div>
<script src="${SWAGGER}/swagger-ui-bundle.js" integrity="sha256-sWTFoiU15A2uCMACcWdKZ+Q37BlQmMVfzt+P+sesPIg=" crossorigin="anonymous"></script>
<script>SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#docs" });</script>
</body>
</html>
`;
