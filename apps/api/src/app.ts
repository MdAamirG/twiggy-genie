import { isIP } from "node:net";
import {
  AppError,
  approveClient,
  type Context,
  orderRoute,
  createEvalUser,
  createLimiter,
  createToken,
  type ErrorCode,
  issueToken,
  listTokens,
  logIn,
  logOut,
  profileOf,
  readChat,
  readRequest,
  revokeToken,
  signUp,
  suggest,
  toAppError,
  type Road,
  type Turns,
  updateProfile,
  type User,
  userForToken,
  type Weather,
} from "@twiggy/core";
import type { LanguageModel } from "ai";
import { type Context as Call, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { chat } from "./chat.ts";
import { orderEvents } from "./events.ts";
import { handleMcp } from "./mcp.ts";
import { metadataUrl, oauthRoutes, type Origins } from "./oauth.ts";
import { DOCS_PAGE, openApi } from "./openapi.ts";
import { REST_ROUTES } from "./rest.ts";

const STATUS: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 429 | 500> = {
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
  CHAT_BUSY: 409,
  EMAIL_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  TOKEN_NOT_FOUND: 404,
  CHAT_NOT_FOUND: 404,
  NOT_IN_CART: 404,
  GROUP_NOT_FOUND: 404,
  GROUP_CLOSED: 409,
  GROUP_FULL: 409,
  NOT_JOINED: 403,
  NOT_THE_HOST: 403,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

const SESSION_COOKIE = "twiggy_session";
/**
 * Not readable by scripts, not sent by other sites' forms. No domain, because the web app proxies the API (D6). Secure only over
 * HTTPS, because Safari drops a Secure cookie on http://localhost. Behind Render's proxy only the header knows how the visitor connected.
 */
const cookieOptions = (c: Call) => {
  const protocol = c.req.header("x-forwarded-proto")?.split(",")[0]!.trim() ?? new URL(c.req.url).protocol.slice(0, -1);
  return { httpOnly: true, secure: protocol === "https", sameSite: "Lax", path: "/" } as const;
};

/** Undefined when the body isn't JSON, which core then refuses in our error format. */
const jsonBody = (c: Call): Promise<unknown> => c.req.json().catch(() => undefined);
/** For routes where every field can be left out, and so the body too. */
const optionalBody = async (c: Call): Promise<unknown> => ((await c.req.text()) ? jsonBody(c) : {});

/** Also true for a visitor who is refused because others share their address. */
const genieIsDone = (ends: Date) => {
  const minute = new Date(Math.ceil(ends.getTime() / 60_000) * 60_000);
  const time = minute.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });
  return `Genie has reached its limit of messages for today, and is back after ${time}.`;
};

type Options = Pick<Context, "db" | "enforceOpenHours" | "confirmTtlSeconds" | "simSpeed"> & {
  now: () => Date;
  origins: Origins;
  /** Messages to Genie a day per visitor (D56). */
  genieDailyLimit: number;
  /** What Genie thinks with. Tests pass a scripted one. */
  /** Genie's model, for one turn. */
  model: () => LanguageModel;
  /** Left out in tests and evals, which then get the suggestion for the hour alone. */
  weather?: (city: User["city"]) => Promise<Weather | undefined>;
  /** Left out in tests and evals, where the rider goes straight. */
  road?: Road;
};

export function createApp({ now, origins, model, weather, road, genieDailyLimit, ...settings }: Options) {
  const { db } = settings;
  const app = new Hono();
  const limit = createLimiter(now);
  const limitDay = createLimiter(now, 24 * 60 * 60 * 1000, genieIsDone);

  /**
   * Cloudflare, in front of Render, names whoever connected, and that can't be forged. Through Vercel that is Vercel, and the
   * visitor is first in the forwarded list. Anyone can write that list when calling Render directly, so one connection
   * has a limit too, too high for visitors who share a Vercel address to notice (D47). Neither header exists locally, and then
   * there is no limit per IP. The visitor comes first, so that one who is over the limit uses up nobody else's share.
   * When the API itself runs on Vercel, Vercel names the visitor, also behind the web app, and overwrites what they claim (D138).
   */
  const limitIp = (c: Call, action: string, max: number, { count = limit, shared = 100 } = {}) => {
    const connected = c.req.header(process.env.VERCEL ? "x-real-ip" : "cf-connecting-ip");
    if (!connected) return;
    const claimed = c.req.header("x-forwarded-for")?.split(",")[0]!.trim() ?? "";
    const visitor = isIP(claimed) ? claimed : connected;
    count(`${action} ${visitor}`, max);
    if (visitor !== connected) count(`${action} via ${connected}`, max * shared);
  };

  app.onError((thrown, c) => {
    const error = toAppError(thrown);
    if (error.code === "RATE_LIMITED") c.header("Retry-After", String(error.details!.retry_after_s));
    return c.json(error.toJSON(), STATUS[error.code]);
  });

  // Must not touch the database: it is polled every 5 minutes, which would stop Neon from ever sleeping (D37).
  // The commit, which Render sets and nothing does locally, tells when a release is live.
  app.get("/health", (c) => c.json({ status: "ok", commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) }));

  // Paths rather than full URLs: behind Render's proxy the request's own URL starts with http.
  app.get("/", (c) =>
    c.json({
      name: "Twiggy API",
      description: "Order food from any AI assistant. Connect an MCP client to /mcp with a bearer token.",
      links: { health: "/health", mcp: "/mcp", docs: "/api/docs", web: origins.web },
      test_token: {
        method: "POST",
        path: "/api/eval/token",
        body: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
        use: "Send the returned token in the header: Authorization: Bearer <token>",
      },
    }),
  );

  app.post("/api/eval/token", async (c) => {
    limitIp(c, "eval token", 300);
    // An empty body means every field is missing, so they all get their defaults (D26).
    const userId = await createEvalUser(db, now(), await optionalBody(c));
    const { token } = await issueToken(db, now(), userId, { kind: "eval" });
    return c.json({ token });
  });

  app.post("/api/auth/signup", async (c) => {
    limitIp(c, "signup", 10);
    return c.json(await signUp(db, now(), await jsonBody(c)), 201);
  });

  app.post("/api/auth/login", async (c) => {
    limitIp(c, "login", 10);
    // Another site's form can't send this type, so it can't log a visitor in to an account of its own.
    if (!c.req.header("content-type")?.startsWith("application/json")) {
      throw new AppError("VALIDATION_ERROR", "Send JSON, with the header Content-Type: application/json.");
    }
    const { session, maxAge, profile } = await logIn(db, now(), await jsonBody(c));
    setCookie(c, SESSION_COOKIE, session, { ...cookieOptions(c), maxAge });
    return c.json(profile);
  });

  app.post("/api/auth/logout", async (c) => {
    const session = getCookie(c, SESSION_COOKIE);
    if (session) await logOut(db, session);
    deleteCookie(c, SESSION_COOKIE, cookieOptions(c));
    return c.body(null, 204);
  });

  const sessionUser = async (c: Call) => {
    const session = getCookie(c, SESSION_COOKIE);
    return session ? userForToken(db, now(), session, "session") : undefined;
  };

  /** The logged-in user. Assistants' tokens don't count, wherever they are sent, or one could weaken a profile (D24). */
  const loggedIn = async (c: Call) => {
    c.header("Cache-Control", "no-store");
    const user = await sessionUser(c);
    if (!user) throw new AppError("UNAUTHORIZED", "Log in first. Tokens for assistants can only shop.");
    return user;
  };

  /** Who is here, for the web app. Being nobody is an answer, not an error, so a visitor's browser logs nothing (D129). */
  app.get("/api/session", async (c) => {
    c.header("Cache-Control", "no-store");
    const user = await sessionUser(c);
    return c.json({ profile: user ? profileOf(user) : null, sim_speed: settings.simSpeed });
  });
  app.get("/api/profile", async (c) => c.json(profileOf(await loggedIn(c))));
  app.put("/api/profile", async (c) => c.json(await updateProfile(db, now(), await loggedIn(c), await jsonBody(c))));

  app.post("/api/tokens", async (c) => c.json(await createToken(db, now(), await loggedIn(c), await jsonBody(c)), 201));
  app.get("/api/tokens", async (c) => c.json(await listTokens(db, await loggedIn(c))));
  app.delete("/api/tokens/:id", async (c) => {
    await revokeToken(db, await loggedIn(c), c.req.param("id"));
    return c.body(null, 204);
  });

  app.route("/", oauthRoutes({ db, now, origins, limitIp }));
  // Only for someone who is logged in: an assistant can't let in another one.
  app.post("/api/oauth/request", async (c) => {
    await loggedIn(c);
    return c.json(await readRequest(db, await jsonBody(c)));
  });
  app.post("/api/oauth/approve", async (c) => c.json(await approveClient(db, now(), await loggedIn(c), await jsonBody(c))));

  const bearerToken = (c: Call) => /^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1];

  const bearerUser = async (c: Call) => {
    const token = bearerToken(c);
    const user = token && (await userForToken(db, now(), token));
    if (user) {
      // Only real tokens are counted, so made-up ones can't fill the memory.
      limit(`token ${token}`, 300);
      return user;
    }
    // The last part tells an assistant how to get a token by itself (D122).
    c.header("WWW-Authenticate", `Bearer realm="twiggy"${token ? ', error="invalid_token"' : ""}, resource_metadata="${metadataUrl(c, origins)}"`);
    throw new AppError("UNAUTHORIZED", "Send a valid token in the header: Authorization: Bearer <token>.");
  };

  /** Whoever is shopping. A bearer token, if sent, is the one that counts: a bad one must not fall back to someone's session. */
  const shopper = async (c: Call) => {
    c.header("Cache-Control", "no-store");
    return (!c.req.header("authorization") && (await sessionUser(c))) || (await bearerUser(c));
  };

  for (const { method, path, run, status = 200 } of REST_ROUTES) {
    app.on(method, path, async (c) => {
      const user = await shopper(c);
      const params: Record<string, string> = c.req.param();
      const body = method === "GET" ? {} : await optionalBody(c);
      // What the path names can't be changed by the body. A body that isn't an object is left for core to refuse.
      const input = Object.keys(params).length === 0 ? body : { ...(body as object | undefined), ...params };
      return c.json(await run({ ...settings, user, now: now(), source: "rest" }, input), status);
    });
  }

  app.get("/api/suggestion", async (c) => {
    const user = await shopper(c);
    return c.json(await suggest({ ...settings, user, now: now(), source: "rest" }, await weather?.(user.city)));
  });

  app.get("/api/orders/:order_id/route", async (c) => {
    const user = await shopper(c);
    return c.json(await orderRoute({ ...settings, user, now: now(), source: "rest" }, c.req.param(), road ?? (() => Promise.resolve(undefined))));
  });

  app.get("/api/events", async (c) => {
    const user = await shopper(c);
    limit(`events ${user.id}`, 300);
    return orderEvents({ ...settings, user, source: "rest" }, now);
  });

  const turns: Turns = new Map();
  app.post("/api/chat", async (c) => {
    const user = await shopper(c);
    // Everyone who comes through Vercel shares this, so 25 visitors can each use up their own day (D127).
    limitIp(c, "genie", 10, { shared: 25 });
    limitIp(c, "genie", genieDailyLimit, { count: limitDay, shared: 25 });
    // Genie shops through our own /mcp with the user's own token, like any other assistant (D3).
    const token = bearerToken(c) ?? getCookie(c, SESSION_COOKIE)!;
    const mcp: typeof fetch = async (url, init) => app.request(url, init);
    return chat({ settings, user, token, mcp, model: model(), now, turns }, await jsonBody(c));
  });
  app.get("/api/chat/:chat_id", async (c) => c.json(await readChat(db, await shopper(c), now(), c.req.param(), turns)));

  const spec = openApi(SESSION_COOKIE);
  app.get("/api/openapi.json", (c) => c.json(spec));
  app.get("/api/docs", (c) => c.html(DOCS_PAGE));

  app.all("/mcp", async (c) => {
    const user = await bearerUser(c);
    return handleMcp({ ...settings, user, now: now(), source: "mcp" }, c.req.raw);
  });

  return app;
}
