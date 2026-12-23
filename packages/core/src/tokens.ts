import { createHash, randomBytes } from "node:crypto";
import { and, asc, authTokens, type Db, eq, users } from "@twiggy/db";
import { z } from "zod";
import { noteActivity } from "./cleanup.ts";
import { dropIdleDemoCart } from "./demo.ts";
import { AppError, parse, typedText } from "./errors.ts";

export type User = typeof users.$inferSelect;
type Kind = typeof authTokens.$inferSelect.kind;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Returns the token once. Only its hash is stored, so it can't be shown again. */
export async function issueToken(
  db: Db,
  now: Date,
  userId: string,
  options: { kind: Kind; name?: string; expires_at?: Date },
): Promise<{ id: string; token: string }> {
  const token = randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(authTokens)
    .values({ token_hash: hash(token), user_id: userId, created_at: now, ...options })
    .returning({ id: authTokens.id });
  return { id: row!.id, token };
}

/** The user a token belongs to, unless it has expired or isn't of the kind asked for. */
export async function userForToken(db: Db, now: Date, token: string, kind?: Kind): Promise<User | undefined> {
  const [row] = await db
    .select({ user: users, expires_at: authTokens.expires_at })
    .from(authTokens)
    .innerJoin(users, eq(users.id, authTokens.user_id))
    .where(and(eq(authTokens.token_hash, hash(token)), kind && eq(authTokens.kind, kind)));
  if (!row || (row.expires_at && now >= row.expires_at)) return undefined;
  await noteActivity(db, now, row.user);
  await dropIdleDemoCart(db, now, row.user);
  return row.user;
}

export const endSession = (db: Db, token: string) =>
  db.delete(authTokens).where(and(eq(authTokens.token_hash, hash(token)), eq(authTokens.kind, "session")));

export const createTokenInput = z.strictObject({ name: typedText(100) });

const tokenOutput = z.object({ id: z.string(), name: z.string().nullable(), created_at: z.string().describe("ISO 8601, UTC") });
export const listTokensOutput = z.object({ tokens: z.array(tokenOutput) });
export const createTokenOutput = tokenOutput.extend({ token: z.string().describe("Shown only this once") });

/** A token for an assistant. It can shop, and nothing else (D24). */
export async function createToken(db: Db, now: Date, user: User, input: unknown): Promise<z.output<typeof createTokenOutput>> {
  const { name } = parse(createTokenInput, input);
  const { id, token } = await issueToken(db, now, user.id, { kind: "mcp", name });
  return { id, name, created_at: now.toISOString(), token };
}

export async function listTokens(db: Db, user: User): Promise<z.output<typeof listTokensOutput>> {
  const rows = await db
    .select({ id: authTokens.id, name: authTokens.name, created_at: authTokens.created_at })
    .from(authTokens)
    .where(and(eq(authTokens.user_id, user.id), eq(authTokens.kind, "mcp")))
    .orderBy(asc(authTokens.created_at), asc(authTokens.id));
  return { tokens: rows.map((row) => ({ ...row, created_at: row.created_at.toISOString() })) };
}

/** Deletes the token, so it stops working at once. */
export async function revokeToken(db: Db, user: User, id: string) {
  const own = and(eq(authTokens.user_id, user.id), eq(authTokens.kind, "mcp"), eq(authTokens.id, id));
  const deleted = z.uuid().safeParse(id).success ? await db.delete(authTokens).where(own).returning() : [];
  if (deleted.length === 0) throw new AppError("TOKEN_NOT_FOUND", "You have no token with that id.");
}
