// The parts of OAuth that assistants call (D122). The user's part is the /connect page of the web app.
import { AppError, createLimiter, exchangeCode, registerClient, toAppError } from "@twiggy/core";
import type { Db } from "@twiggy/db";
import { type Context as Call, Hono } from "hono";
import { cors } from "hono/cors";

/** Where the API and the web app are, without a slash at the end. Never read from a request, which could name any host. */
export type Origins = { api: string; web: string };

/** The web address passes some paths on to us (D6), and adds this mark, because a client compares what we say with the address it used. */
const originOf = (c: Call, origins: Origins) => (c.req.query("via") === "web" ? origins.web : origins.api);

export const metadataUrl = (c: Call, origins: Origins) => `${originOf(c, origins)}/.well-known/oauth-protected-resource/mcp`;

/** In the format of RFC 6749, which differs from our own. */
const refuse = (c: Call, error: string, error_description: string) => c.json({ error, error_description }, 400);

type LimitIp = (c: Call, action: string, max: number, options?: { count?: ReturnType<typeof createLimiter> }) => void;

export function oauthRoutes({ db, now, origins, limitIp }: { db: Db; now: () => Date; origins: Origins; limitIp: LimitIp }) {
  const app = new Hono();
  const limitDay = createLimiter(now, 24 * 60 * 60 * 1000);
  // Clients that run in a browser call these from their own sites. No cookie counts here, so any site may.
  app.use("/.well-known/*", cors());
  app.use("/oauth/*", cors());

  for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
    app.get(path, (c) => {
      const origin = originOf(c, origins);
      return c.json({ resource: `${origin}/mcp`, resource_name: "Twiggy", authorization_servers: [origin], bearer_methods_supported: ["header"] });
    });
  }

  for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/mcp"]) {
    app.get(path, (c) => {
      const origin = originOf(c, origins);
      return c.json({
        issuer: origin,
        authorization_endpoint: `${origins.web}/connect`,
        token_endpoint: `${origin}/oauth/token`,
        registration_endpoint: `${origin}/oauth/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    });
  }

  app.post("/oauth/register", async (c) => {
    limitIp(c, "oauth register", 20);
    limitIp(c, "oauth register", 100, { count: limitDay }); // each one is stored
    const body: unknown = await c.req.json().catch(() => undefined);
    try {
      const client = await registerClient(db, now(), body);
      return c.json({ ...client, token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] }, 201);
    } catch (thrown) {
      const { code, message, details } = toAppError(thrown);
      if (code !== "VALIDATION_ERROR") throw thrown;
      const { redirect_uris } = details!.fields as { redirect_uris?: string[] };
      return refuse(c, redirect_uris ? "invalid_redirect_uri" : "invalid_client_metadata", message);
    }
  });

  app.post("/oauth/token", async (c) => {
    limitIp(c, "oauth token", 60);
    c.header("Cache-Control", "no-store");
    const { grant_type, ...fields } = await c.req.parseBody();
    if (grant_type !== "authorization_code") return refuse(c, "unsupported_grant_type", "Only authorization_code is supported.");
    try {
      const token = await exchangeCode(db, now(), fields);
      if (!token) return refuse(c, "invalid_grant", "The code is wrong, used or expired. Connect again.");
      return c.json({ access_token: token, token_type: "Bearer" });
    } catch (thrown) {
      if (thrown instanceof AppError && thrown.code === "VALIDATION_ERROR") return refuse(c, "invalid_request", thrown.message);
      throw thrown;
    }
  });

  return app;
}
