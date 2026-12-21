import { createHash, randomBytes } from "node:crypto";
import { authTokens, type Db, eq, users } from "@twiggy/db";

export type User = typeof users.$inferSelect;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Returns the token once. Only its hash is stored, so it can't be shown again. */
export async function issueToken(
  db: Db,
  now: Date,
  userId: string,
  kind: typeof authTokens.$inferInsert.kind,
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(authTokens).values({ token_hash: hash(token), user_id: userId, kind, created_at: now });
  return token;
}

export async function userForToken(db: Db, token: string): Promise<User | undefined> {
  const [row] = await db
    .select({ user: users })
    .from(authTokens)
    .innerJoin(users, eq(users.id, authTokens.user_id))
    .where(eq(authTokens.token_hash, hash(token)));
  return row?.user;
}
