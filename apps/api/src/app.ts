import { AppError, createEvalUser, type ErrorCode, issueToken, toAppError, userForToken } from "@twiggy/core";
import type { Db } from "@twiggy/db";
import { Hono } from "hono";
import { handleMcp } from "./mcp.ts";

const STATUS: Record<ErrorCode, 400 | 401 | 404 | 500> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  RESTAURANT_NOT_FOUND: 404,
  INTERNAL_ERROR: 500,
};

export function createApp({ db, now }: { db: Db; now: () => Date }) {
  const app = new Hono();

  app.onError((thrown, c) => {
    const error = toAppError(thrown);
    return c.json(error.toJSON(), STATUS[error.code]);
  });

  // Must not touch the database: it is polled every 5 minutes, which would stop Neon from ever sleeping (D37).
  app.get("/health", (c) => c.json({ status: "ok" }));

  app.post("/api/eval/token", async (c) => {
    // An empty body means every field is missing, so they all get their defaults (D26).
    const body: unknown = (await c.req.text()) ? await c.req.json().catch(() => undefined) : {};
    const userId = await createEvalUser(db, now(), body);
    return c.json({ token: await issueToken(db, now(), userId, "eval") });
  });

  app.all("/mcp", async (c) => {
    const token = /^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1];
    const user = token && (await userForToken(db, token));
    if (!user) {
      c.header("WWW-Authenticate", `Bearer realm="twiggy"${token ? ', error="invalid_token"' : ""}`);
      throw new AppError("UNAUTHORIZED", "Send a valid token in the header: Authorization: Bearer <token>.");
    }
    return handleMcp(db, user, c.req.raw);
  });

  return app;
}
