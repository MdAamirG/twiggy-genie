import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  type StandardSchemaWithJSON,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import {
  type Context,
  getMenu,
  getMenuInput,
  getMenuOutput,
  searchInput,
  searchOutput,
  searchRestaurants,
  toAppError,
} from "@twiggy/core";

/** Handles one `/mcp` request. Stateless, and always answers in plain JSON (D25). */
export async function handleMcp(ctx: Context, request: Request): Promise<Response> {
  // For 2025-era clients the SDK's default is an event stream, so they get a transport set to JSON.
  if (request.method === "POST" && (await isLegacyRequest(request))) {
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await buildServer(ctx).connect(transport);
    return transport.handleRequest(request);
  }
  return createMcpHandler(() => buildServer(ctx)).fetch(request);
}

function buildServer(ctx: Context) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });

  server.registerTool(
    "get_menu",
    {
      description:
        "Read a restaurant's full menu. Never offer a dish whose safe_for_you is false; blocked_reason says why. " +
        "Also works for restaurants that aren't taking orders (is_open false).",
      inputSchema: publishOnly(getMenuInput),
      outputSchema: getMenuOutput,
      annotations: { readOnlyHint: true },
    },
    (args) => respond(() => getMenu(ctx, args)),
  );

  server.registerTool(
    "search_restaurants",
    {
      description:
        "Find dishes and restaurants that can deliver to the user now. Returns only dishes that are safe for the user's " +
        "diet and allergies; excluded_summary says how many were left out and why. Pass every allergy the user mentions " +
        "in exclude_allergens. If nothing is found, follow the hint.",
      inputSchema: publishOnly(searchInput),
      outputSchema: searchOutput,
      annotations: { readOnlyHint: true },
    },
    (args) => respond(() => searchRestaurants(ctx, args)),
  );

  return server;
}

/** Publishes the schema but leaves checking to core, so that bad arguments get our error format (D33). */
function publishOnly(schema: StandardSchemaWithJSON): StandardSchemaWithJSON {
  return { "~standard": { ...schema["~standard"], validate: (value) => ({ value }) } };
}

/** Success carries structured content; failure is JSON text only, or SDK clients would reject it (D18). */
async function respond(run: () => Promise<Record<string, unknown>>) {
  try {
    const result = await run();
    return { content: [{ type: "text" as const, text: JSON.stringify(result) }], structuredContent: result };
  } catch (error) {
    return { content: [{ type: "text" as const, text: JSON.stringify(toAppError(error)) }], isError: true };
  }
}
