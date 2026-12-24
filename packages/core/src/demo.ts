import { and, carts, type Db, dishes, eq, inArray, lt, notInArray, orderItems, orders, users } from "@twiggy/db";
import { hashPassword } from "./password.ts";
import { newUser, profileColumns } from "./profile.ts";
import type { User } from "./tokens.ts";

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

/**
 * What each demo user ordered in the past, always from the same restaurant and with a favourite, so that they have a usual (D82).
 * Quantities by dish id.
 */
const PAST_ORDERS: Record<string, { id: string; placed_at: string; dishes: Record<string, number> }[]> = {
  "veg@example.com": [
    { id: "ord_demo_veg_1", placed_at: "2026-12-12T20:10:00+05:30", dishes: { D1206: 1, D1201: 1 } },
    { id: "ord_demo_veg_2", placed_at: "2026-12-16T13:25:00+05:30", dishes: { D1206: 1, D1203: 1 } },
    { id: "ord_demo_veg_3", placed_at: "2026-12-19T20:40:00+05:30", dishes: { D1206: 1, D1201: 1 } },
  ],
  "jain@example.com": [
    { id: "ord_demo_jain_1", placed_at: "2026-12-11T09:15:00+05:30", dishes: { D1833: 1, D1832: 1 } },
    { id: "ord_demo_jain_2", placed_at: "2026-12-15T10:05:00+05:30", dishes: { D1833: 2 } },
    { id: "ord_demo_jain_3", placed_at: "2026-12-20T09:30:00+05:30", dishes: { D1833: 1, D1832: 1 } },
  ],
  "nonveg@example.com": [
    { id: "ord_demo_nonveg_1", placed_at: "2026-12-10T21:05:00+05:30", dishes: { D0813: 1, D0805: 1 } },
    { id: "ord_demo_nonveg_2", placed_at: "2026-12-14T20:20:00+05:30", dishes: { D0813: 2, D0804: 1 } },
    { id: "ord_demo_nonveg_3", placed_at: "2026-12-18T21:15:00+05:30", dishes: { D0813: 1, D0805: 2 } },
  ],
};

const demoUserIds = (db: Db) => db.select({ id: users.id }).from(users).where(inArray(users.email, DEMO_USERS.map(({ email }) => email)));

/** Visitors' orders go after a day. The past orders above never do. */
export const deleteOldDemoOrders = (db: Db, now: Date) =>
  db.delete(orders).where(
    and(
      inArray(orders.user_id, demoUserIds(db)),
      lt(orders.placed_at, new Date(now.getTime() - 24 * 60 * 60 * 1000)),
      notInArray(orders.id, Object.values(PAST_ORDERS).flat().map(({ id }) => id)),
    ),
  );

/** Deleting a cart also ends the allergies said in the chat, which are kept on it (D42). */
export const emptyDemoCarts = (db: Db) =>
  db.delete(carts).where(inArray(carts.user_id, demoUserIds(db)));

/** The columns of a demo user as the README describes them. */
const asInReadme = (profile: (typeof DEMO_USERS)[number]["profile"]) => ({ ...profileColumns(profile), profile_changed_at: null });

/**
 * The next visitor shouldn't find what the last one left: a cart (D98) or a profile (D108) that nobody changed for an hour. Checked when a
 * demo user does anything, because a timer would keep the database awake (D37). Returns the user as they are now.
 */
export async function resetIdleDemo(db: Db, now: Date, user: User): Promise<User> {
  const demo = DEMO_USERS.find(({ email }) => email === user.email);
  if (!demo) return user;
  const anHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  await db.delete(carts).where(and(eq(carts.user_id, user.id), lt(carts.updated_at, anHourAgo)));
  if (!user.profile_changed_at || user.profile_changed_at >= anHourAgo) return user;
  // Not if another visitor has changed it since `user` was read.
  await db.update(users).set(asInReadme(demo.profile)).where(and(eq(users.id, user.id), lt(users.profile_changed_at, anHourAgo)));
  const [current] = await db.select().from(users).where(eq(users.id, user.id));
  return current!;
}

/** Creates the demo users, or puts their profiles back as the README describes them, and their past orders. */
export async function ensureDemoUsers(db: Db, now: Date) {
  for (const { email, password, profile } of DEMO_USERS) {
    const columns = asInReadme(profile);
    const restored = await db.update(users).set(columns).where(eq(users.email, email)).returning({ id: users.id });
    if (restored.length === 0) {
      await db
        .insert(users)
        .values({ ...newUser(columns, now), email, password_hash: await hashPassword(password) })
        .onConflictDoNothing({ target: users.email }); // two servers may start at once
    }
    const [user] = await db.select().from(users).where(eq(users.email, email));
    await restorePastOrders(db, user!);
  }
}

const restorePastOrders = (db: Db, user: typeof users.$inferSelect) =>
  db.transaction(async (tx) => {
    const past = PAST_ORDERS[user.email!]!;
    const menu = await tx.select().from(dishes).where(inArray(dishes.id, past.flatMap((order) => Object.keys(order.dishes))));
    await tx.delete(orders).where(inArray(orders.id, past.map(({ id }) => id)));
    for (const { id, placed_at, dishes: quantities } of past) {
      const lines = menu.flatMap((dish) => (quantities[dish.id] ? [{ dish, quantity: quantities[dish.id]! }] : []));
      const added = await tx
        .insert(orders)
        .values({
          ...{ id, user_id: user.id, confirmation_id: `cf_${id}`, restaurant_id: lines[0]!.dish.restaurant_id, address_text: user.address_text! },
          ...{ total: lines.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0), placed_at: new Date(placed_at) },
          ...{ prep_minutes: 20, travel_minutes: 15 },
        })
        .onConflictDoNothing() // the other server was first
        .returning({ id: orders.id });
      if (added.length === 0) continue;
      await tx.insert(orderItems).values(lines.map(({ dish, quantity }) => ({ order_id: id, dish_id: dish.id, name: dish.name, quantity, price: dish.price })));
    }
  });
