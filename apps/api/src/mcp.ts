import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  type StandardSchemaWithJSON,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { getMenu, getMenuInput, getMenuOutput, toAppError } from "@twiggy/core";
import type { Db } from "@twiggy/db";

/** Handles one `/mcp` request. Stateless, and always answers in plain JSON (D25). */
export async function handleMcp(db: Db, request: Request): Promise<Response> {
  // For 2025-era clients the SDK's default is an event stream, so they get a transport set to JSON.
  if (request.method === "POST" && (await isLegacyRequest(request))) {
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await buildServer(db).connect(transport);
    return transport.handleRequest(request);
  }
  return createMcpHandler(() => buildServer(db)).fetch(request);
}

function buildServer(db: Db) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });

  server.registerTool(
    "get_menu",
    {
      description: "Read a restaurant's full menu. Also works for restaurants that aren't taking orders.",
      inputSchema: publishOnly(getMenuInput),
      outputSchema: getMenuOutput,
      annotations: { readOnlyHint: true },
    },
    (args) => respond(() => getMenu(db, args)),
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
