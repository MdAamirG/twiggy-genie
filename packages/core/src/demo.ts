import { type Db, eq, users } from "@twiggy/db";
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

/** Creates the demo users, or puts their profiles back as the README describes them, since anyone can change them. */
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
