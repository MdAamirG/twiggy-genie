import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  type StandardSchemaWithJSON,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { type Context, toAppError } from "@twiggy/core";
import { type Tool, TOOLS } from "./tools.ts";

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

  for (const [name, { description, input, output, annotations, run }] of Object.entries<Tool>(TOOLS)) {
    server.registerTool(
      name,
      { description, inputSchema: publishOnly(input), outputSchema: output, annotations },
      (args) => respond(() => run(ctx, args)),
    );
  }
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
