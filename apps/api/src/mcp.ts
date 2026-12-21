import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  type StandardSchemaWithJSON,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { getMenu, getMenuInput, getMenuOutput, toAppError, type User } from "@twiggy/core";
import type { Db } from "@twiggy/db";

/** Handles one `/mcp` request. Stateless, and always answers in plain JSON (D25). */
export async function handleMcp(db: Db, user: User, request: Request): Promise<Response> {
  // For 2025-era clients the SDK's default is an event stream, so they get a transport set to JSON.
  if (request.method === "POST" && (await isLegacyRequest(request))) {
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await buildServer(db, user).connect(transport);
    return transport.handleRequest(request);
  }
  return createMcpHandler(() => buildServer(db, user)).fetch(request);
}

function buildServer(db: Db, user: User) {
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
    (args) => respond(() => getMenu(db, user, args)),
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
