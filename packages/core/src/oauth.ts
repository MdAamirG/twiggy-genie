// How an assistant gets a token when the user gives it only our URL (OAuth 2.1, D122). It ends with an ordinary token for assistants:
// it can only shop, and the user can revoke it on their profile page.
import { createHash, randomBytes } from "node:crypto";
import { type Db, eq, oauthClients, oauthCodes } from "@twiggy/db";
import { z } from "zod";
import { AppError, idText, parse } from "./errors.ts";
import { hash, issueToken, type User } from "./tokens.ts";

const CODE_MS = 5 * 60 * 1000;
/** Apps that open their own kind of link. A list, because a javascript: link would run on our page. */
const APP_SCHEMES = ["cursor:", "vscode:", "vscode-insiders:", "windsurf:"];
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

const isLoopback = (url: URL) => url.protocol === "http:" && LOOPBACK.includes(url.hostname);
function isSafeRedirect(uri: string) {
  const url = URL.parse(uri);
  if (!url || uri.includes("#") || url.username || url.password) return false;
  return url.protocol === "https:" || isLoopback(url) || APP_SCHEMES.includes(url.protocol);
}

export const registerInput = z.object({
  redirect_uris: z.array(z.string().max(500).refine(isSafeRedirect, "Use https, or http on localhost")).min(1).max(5),
  // Hidden characters could make a name read as another.
  client_name: z.string().default("").transform((name) => name.replaceAll(/\p{C}/gu, "").trim().slice(0, 100) || "An assistant"),
});

export const authorizeInput = z.object({
  response_type: z.literal("code"),
  client_id: idText(),
  redirect_uri: idText(),
  code_challenge: z.string().regex(/^[\w-]{43}$/, "Send a PKCE challenge, made with S256"),
  code_challenge_method: z.literal("S256"),
  state: z.string().max(4000).optional(),
});
export const requestOutput = z.object({
  client_name: z.string().describe("As the assistant calls itself"),
  goes_to: z.string().describe("Where the answer is sent"),
  cancel_url: z.string().describe("Where to go if the user says no"),
});
export const approveOutput = z.object({ redirect_to: z.string().describe("Where to go now, with a code for the assistant") });

export const exchangeInput = z.object({ code: z.string(), client_id: z.string(), code_verifier: z.string(), redirect_uri: z.string().optional() });

export async function registerClient(db: Db, now: Date, input: unknown) {
  const { redirect_uris, client_name: name } = parse(registerInput, input);
  const id = randomBytes(16).toString("base64url");
  await db.insert(oauthClients).values({ id, name, redirect_uris, created_at: now });
  return { client_id: id, client_name: name, redirect_uris };
}

/** Exactly as registered, except that an app on the user's computer can't know its port beforehand (RFC 8252). */
function isRegistered(uri: string, registered: string[]) {
  if (registered.includes(uri)) return true;
  const withoutPort = (text: string) => {
    const url = URL.parse(text);
    if (!url || !isLoopback(url)) return undefined;
    url.port = "";
    return url.href;
  };
  const wanted = isSafeRedirect(uri) ? withoutPort(uri) : undefined;
  return wanted !== undefined && registered.some((known) => withoutPort(known) === wanted);
}

/** Refuses on our own page rather than at the assistant's address, which can't be trusted before this. */
async function checked(db: Db, input: unknown) {
  const request = parse(authorizeInput, input);
  const [client] = await db.select().from(oauthClients).where(eq(oauthClients.id, request.client_id));
  if (!client) throw new AppError("VALIDATION_ERROR", "Twiggy doesn't know this assistant. Remove Twiggy from it and add it again.");
  if (!isRegistered(request.redirect_uri, client.redirect_uris)) {
    throw new AppError("VALIDATION_ERROR", "This link would send you to an address that the assistant never gave us, so we stopped here.");
  }
  return { ...request, client };
}

function backTo({ redirect_uri, state }: { redirect_uri: string; state?: string }, answer: Record<string, string>) {
  const url = new URL(redirect_uri);
  for (const [name, value] of Object.entries({ ...answer, ...(state !== undefined && { state }) })) url.searchParams.set(name, value);
  return url.href;
}

/** What the user is asked to agree to. */
export async function readRequest(db: Db, input: unknown): Promise<z.output<typeof requestOutput>> {
  const request = await checked(db, input);
  const url = new URL(request.redirect_uri);
  const app = isLoopback(url) ? "an app on this computer" : `the ${url.protocol.slice(0, -1)} app on this computer`;
  return {
    client_name: request.client.name,
    goes_to: url.protocol === "https:" ? url.host : app,
    cancel_url: backTo(request, { error: "access_denied" }),
  };
}

/** The user's yes. */
export async function approveClient(db: Db, now: Date, user: User, input: unknown): Promise<z.output<typeof approveOutput>> {
  const request = await checked(db, input);
  const { client_id, redirect_uri, code_challenge } = request;
  const code = randomBytes(32).toString("base64url");
  await db.update(oauthClients).set({ approved: true }).where(eq(oauthClients.id, client_id));
  await db
    .insert(oauthCodes)
    .values({ code_hash: hash(code), client_id, user_id: user.id, redirect_uri, code_challenge, expires_at: new Date(now.getTime() + CODE_MS) });
  return { redirect_to: backTo(request, { code }) };
}

/** A token for a code, or undefined. Any try spends the code, so that a stolen one can't be guessed at. */
export async function exchangeCode(db: Db, now: Date, input: unknown): Promise<string | undefined> {
  const { code, client_id, code_verifier, redirect_uri } = parse(exchangeInput, input);
  const [given] = await db.delete(oauthCodes).where(eq(oauthCodes.code_hash, hash(code))).returning();
  if (!given || now >= given.expires_at || given.client_id !== client_id) return undefined;
  if (redirect_uri !== undefined && redirect_uri !== given.redirect_uri) return undefined;
  if (createHash("sha256").update(code_verifier).digest("base64url") !== given.code_challenge) return undefined;
  const [client] = await db.select().from(oauthClients).where(eq(oauthClients.id, client_id));
  const { token } = await issueToken(db, now, given.user_id, { kind: "mcp", name: client!.name });
  return token;
}
