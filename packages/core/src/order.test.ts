import { type Db, eq, openDb, seed, users } from "@twiggy/db";
import { afterAll, beforeAll, expect, test } from "vitest";
import { addToCart } from "./cart.ts";
import type { Context } from "./context.ts";
import { placeOrder, previewOrder } from "./order.ts";
import { createEvalUser } from "./profile.ts";

let conn: Awaited<ReturnType<typeof openDb>>;
beforeAll(async () => {
  conn = await openDb("memory://");
  await conn.migrate();
  await seed(conn.db);
});
afterAll(() => conn.close());

const contextFor = async (db: Db): Promise<Context> => {
  const now = new Date("2026-12-22T12:00:00+05:30");
  const id = await createEvalUser(db, now, {});
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return { db, user: user!, now, enforceOpenHours: false, confirmTtlSeconds: 300, simSpeed: 1, source: "mcp" };
};

// The same context is used throughout, like a call that was signed in before the change and then had to wait.
test.each([
  ["G-ALG: an allergy", { allergens: ["gluten"] }, "CART_BLOCKED"],
  ["G-CONF: an address", { address_text: "221B Baker Street" }, "CART_CHANGED"],
])("%s saved while place_order was waiting still counts", async (_name, change, code) => {
  const ctx = await contextFor(conn.db);
  await addToCart(ctx, { dish_id: "D0003" }); // Rava Upma, has gluten
  const { confirmation_id } = await previewOrder(ctx, {});
  await conn.db.update(users).set(change).where(eq(users.id, ctx.user.id));

  await expect(placeOrder(ctx, { confirmation_id })).rejects.toMatchObject({ code });
});
