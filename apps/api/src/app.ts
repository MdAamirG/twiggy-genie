import { AppError, type Context, createEvalUser, type ErrorCode, issueToken, toAppError, userForToken } from "@twiggy/core";
import { Hono } from "hono";
import { handleMcp } from "./mcp.ts";

const STATUS: Record<ErrorCode, 400 | 401 | 404 | 409 | 500> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  RESTAURANT_NOT_FOUND: 404,
  UNKNOWN_ALLERGEN: 400,
  DISH_NOT_FOUND: 404,
  DIET_BLOCKED: 409,
  ALLERGEN_BLOCKED: 409,
  RESTAURANT_CLOSED: 409,
  DIFFERENT_RESTAURANT: 409,
  INVALID_QUANTITY: 400,
  CART_BLOCKED: 409,
  CART_EMPTY: 409,
  ADDRESS_REQUIRED: 409,
  CONFIRMATION_INVALID: 404,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_USED: 409,
  CART_CHANGED: 409,
  ACKNOWLEDGEMENT_REQUIRED: 409,
  ORDER_NOT_FOUND: 404,
  CANNOT_CANCEL: 409,
  INTERNAL_ERROR: 500,
};

type Options = Pick<Context, "db" | "enforceOpenHours" | "confirmTtlSeconds" | "simSpeed"> & { now: () => Date };

export function createApp({ now, ...settings }: Options) {
  const { db } = settings;
  const app = new Hono();

  app.onError((thrown, c) => {
    const error = toAppError(thrown);
    return c.json(error.toJSON(), STATUS[error.code]);
  });

  // Must not touch the database: it is polled every 5 minutes, which would stop Neon from ever sleeping (D37).
  app.get("/health", (c) => c.json({ status: "ok" }));

  // Paths rather than full URLs: behind Render's proxy the request's own URL starts with http.
  app.get("/", (c) =>
    c.json({
      name: "Twiggy API",
      description: "Order food from any AI assistant. Connect an MCP client to /mcp with a bearer token.",
      links: { health: "/health", mcp: "/mcp", web: "https://twiggy-genie-web-beta.vercel.app" },
      test_token: {
        method: "POST",
        path: "/api/eval/token",
        body: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
        use: "Send the returned token in the header: Authorization: Bearer <token>",
      },
    }),
  );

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
    return handleMcp({ ...settings, user, now: now(), source: "mcp" }, c.req.raw);
  });

  return app;
}
