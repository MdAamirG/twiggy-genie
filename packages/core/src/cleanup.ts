import { and, type Db, eq, like, lt, oauthClients, oauthCodes, or, users } from "@twiggy/db";
import { deleteOldDemoOrders, emptyDemoCarts, ensureDemoUsers } from "./demo.ts";
import type { User } from "./tokens.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Accounts that Quick start signs up (D125). The .test ending can't be a real address. */
const GUEST = "guest-%@twiggy.test";
const isGuest = ({ email }: User) => email !== null && email.startsWith("guest-") && email.endsWith("@twiggy.test");

/** Records that a test user or a guest is in use, at most once an hour, so that reading a menu isn't a write each time. */
export async function noteActivity(db: Db, now: Date, user: User) {
  if ((user.is_eval || isGuest(user)) && now.getTime() - user.last_active_at.getTime() >= HOUR) {
    await db.update(users).set({ last_active_at: now }).where(eq(users.id, user.id));
  }
}

/**
 * Deletes test users and guests who did nothing for 7 days, and the accounts `pnpm smoke` signed up more than 24 hours ago, with
 * their tokens, carts and orders (D27). Returns how many. The extra hour is for activity that wasn't recorded.
 */
export async function deleteIdleUsers(db: Db, now: Date) {
  const before = (ms: number) => new Date(now.getTime() - ms);
  const deleted = await db
    .delete(users)
    .where(
      or(
        and(or(eq(users.is_eval, true), like(users.email, GUEST)), lt(users.last_active_at, before(7 * DAY + HOUR))),
        and(like(users.email, "smoke-%@twiggy.test"), lt(users.created_at, before(DAY))),
      ),
    )
    .returning({ id: users.id });
  return deleted.length;
}

/** What the server does every day. Returns how many users it deleted. */
export async function cleanUp(db: Db, now: Date) {
  await ensureDemoUsers(db, now);
  await emptyDemoCarts(db);
  await deleteOldDemoOrders(db, now);
  await db.delete(oauthCodes).where(lt(oauthCodes.expires_at, now));
  await db.delete(oauthClients).where(and(eq(oauthClients.approved, false), lt(oauthClients.created_at, new Date(now.getTime() - DAY))));
  return deleteIdleUsers(db, now);
}
