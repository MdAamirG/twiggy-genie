import { and, carts, type Db, eq, inArray, lt, users } from "@twiggy/db";
import { hashPassword } from "./password.ts";
import { newUser, profileColumns } from "./profile.ts";

/** Public logins, listed in the README. */
export const DEMO_USERS = [
  {
    email: "veg@example.com",
    password: "twiggy-veg-demo",
    profile: {
      ...{ name: "Demo: veg, no peanuts", diet: "veg", allergens: ["peanut"], budget: 500 },
      ...{ city: "Bengaluru", address: "12 Church Street, Bengaluru 560001", lat: 12.975, lng: 77.605 },
    },
  },
  {
    email: "jain@example.com",
    password: "twiggy-jain-demo",
    profile: {
      ...{ name: "Demo: Jain", diet: "jain", allergens: [], budget: 600 },
      ...{ city: "Mumbai", address: "8 Marine Drive, Mumbai 400020", lat: 18.944, lng: 72.823 },
    },
  },
  {
    email: "nonveg@example.com",
    password: "twiggy-nonveg-demo",
    profile: {
      ...{ name: "Demo: non-veg", diet: "nonveg", allergens: [], budget: 1000 },
      ...{ city: "Delhi", address: "20 Connaught Place, New Delhi 110001", lat: 28.6315, lng: 77.2167 },
    },
  },
];

export const isDemo = ({ email }: { email: string | null }) => DEMO_USERS.some((demo) => demo.email === email);

/** Deleting a cart also ends the allergies said in the chat, which are kept on it (D42). */
export const emptyDemoCarts = (db: Db) =>
  db.delete(carts).where(inArray(carts.user_id, db.select({ id: users.id }).from(users).where(inArray(users.email, DEMO_USERS.map(({ email }) => email)))));

/**
 * The next visitor shouldn't find what the last one left (D98). Checked when a demo user does anything, because a timer would keep the
 * database awake (D37).
 */
export async function dropIdleDemoCart(db: Db, now: Date, user: { id: string; email: string | null }) {
  const anHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  if (isDemo(user)) await db.delete(carts).where(and(eq(carts.user_id, user.id), lt(carts.updated_at, anHourAgo)));
}

/** Creates the demo users, or puts their profiles back as the README describes them. */
export async function ensureDemoUsers(db: Db, now: Date) {
  for (const { email, password, profile } of DEMO_USERS) {
    const columns = profileColumns(profile);
    const restored = await db.update(users).set(columns).where(eq(users.email, email)).returning({ id: users.id });
    if (restored.length > 0) continue;
    await db
      .insert(users)
      .values({ ...newUser(columns, now), email, password_hash: await hashPassword(password) })
      .onConflictDoNothing({ target: users.email }); // two servers may start at once
  }
}
