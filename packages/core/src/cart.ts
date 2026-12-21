import { and, asc, auditLog, cartItems, carts, type Db, dishes, eq, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { blockedReason } from "./dietary.ts";
import { AppError, parse } from "./errors.ts";
import { etaMin } from "./eta.ts";
import { isOrderable } from "./hours.ts";
import { publicRestaurant, restaurantOutput } from "./restaurant.ts";
import type { User } from "./tokens.ts";

const MAX_QUANTITY = 20;

export const addToCartInput = z.object({
  dish_id: z.string().describe("Dish id, for example D0001"),
  // The limits are checked below, because going over them has its own error code.
  quantity: z.number().int().default(1).describe(`At most ${MAX_QUANTITY} of a dish in the cart. 0 with mode "set" removes it`),
  mode: z.enum(["add", "set"]).default("add").describe('"add" adds to the quantity in the cart; "set" replaces it'),
  replace_cart: z
    .boolean()
    .default(false)
    .describe("Empty the cart first if it holds another restaurant's dishes. Only after the user agrees"),
});

export const viewCartInput = z.object({});

export const cartOutput = z.object({
  restaurant: restaurantOutput.optional().describe("Missing when the cart is empty"),
  lines: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      price: z.number().describe("Rupees, for one"),
      line_total: z.number(),
    }),
  ),
  total: z.number().describe("Rupees"),
  eta_min: z.number().optional().describe("Minutes until delivery if ordered now"),
  warnings: z.array(z.string()).describe("Tell the user"),
});
type Cart = z.output<typeof cartOutput>;

/** Adds a dish or sets its quantity. A refused dish changes nothing, and is written to the audit log. */
export async function addToCart(ctx: Context, input: unknown): Promise<Cart> {
  const { db, user, now, source } = ctx;
  const args = parse(addToCartInput, input);
  const [found] = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
    .where(eq(dishes.id, args.dish_id));
  if (!found) throw new AppError("DISH_NOT_FOUND", `There is no dish with id ${args.dish_id}.`);

  try {
    return await db.transaction((tx) => changeCart(tx, ctx, found, args));
  } catch (error) {
    // Outside the transaction, which has just been undone.
    if (error instanceof AppError) {
      await db.insert(auditLog).values({
        user_id: user.id,
        source,
        action: "add_to_cart",
        decision: "blocked",
        reason: `${error.code}: ${error.message}`,
        subject_id: args.dish_id,
        created_at: now,
      });
    }
    throw error;
  }
}

export const viewCart = ({ db, user }: Context, input: unknown): Promise<Cart> => {
  parse(viewCartInput, input);
  return describeCart(db, user);
};

async function changeCart(
  tx: Db,
  ctx: Context,
  { dish, restaurant }: { dish: typeof dishes.$inferSelect; restaurant: typeof restaurants.$inferSelect },
  { quantity, mode, replace_cart }: z.output<typeof addToCartInput>,
): Promise<Cart> {
  const { user, now } = ctx;
  // Writing the row also locks it, so that two calls at once can't both pass the checks below.
  const [cart] = await tx
    .insert(carts)
    .values({ user_id: user.id, updated_at: now })
    .onConflictDoUpdate({ target: carts.user_id, set: { updated_at: now } })
    .returning();
  const cart_id = cart!.id;
  const thisLine = and(eq(cartItems.cart_id, cart_id), eq(cartItems.dish_id, dish.id));

  // Removing a dish skips every check, or a dish that became unsafe or closed would be stuck in the cart.
  if (mode === "set" && quantity === 0) {
    await tx.delete(cartItems).where(thisLine);
    const left = await tx.select().from(cartItems).where(eq(cartItems.cart_id, cart_id));
    if (left.length === 0) await tx.delete(carts).where(eq(carts.id, cart_id));
    return describeCart(tx, user);
  }

  if (quantity < 1) {
    throw new AppError("INVALID_QUANTITY", 'Quantity must be 1 or more. To remove a dish, use mode "set" with quantity 0.');
  }
  // Safety comes before the restaurant, so that nobody offers to switch to a dish the user can't have.
  const reason = blockedReason(dish, user);
  if (reason) {
    const hasAllergen = blockedReason(dish, { ...user, diet: "nonveg" }) !== undefined;
    throw new AppError(hasAllergen ? "ALLERGEN_BLOCKED" : "DIET_BLOCKED", `${dish.name} isn't safe for this user. ${reason}`);
  }
  if (!isOrderable(restaurant, ctx)) {
    throw new AppError("RESTAURANT_CLOSED", `${restaurant.name} isn't taking orders now.`);
  }

  const lines = await linesOf(tx, user);
  const current = lines[0]?.restaurant;
  const switching = current !== undefined && current.id !== restaurant.id;
  if (switching && !replace_cart) {
    throw new AppError(
      "DIFFERENT_RESTAURANT",
      `The cart has dishes from ${current.name}, and ${dish.name} is from ${restaurant.name}. An order can only have one ` +
        "restaurant. Ask the user whether to empty the cart; if they agree, call again with replace_cart true.",
    );
  }
  const inCart = lines.find((line) => line.dish.id === dish.id)?.quantity ?? 0;
  const total = mode === "set" ? quantity : inCart + quantity;
  if (total > MAX_QUANTITY) {
    throw new AppError(
      "INVALID_QUANTITY",
      `At most ${MAX_QUANTITY} of a dish can be in the cart. It has ${inCart} of ${dish.name}, and this would make it ${total}.`,
    );
  }

  if (switching) await tx.delete(cartItems).where(eq(cartItems.cart_id, cart_id));
  await tx
    .insert(cartItems)
    .values({ cart_id, dish_id: dish.id, quantity: total })
    .onConflictDoUpdate({ target: [cartItems.cart_id, cartItems.dish_id], set: { quantity: total } });

  const view = await describeCart(tx, user);
  if (switching) {
    const removed = lines.map((line) => `${line.quantity} × ${line.dish.name}`).join(", ");
    view.warnings.push(`Removed from the cart: ${removed}, from ${current.name}.`);
  }
  return view;
}

const linesOf = (db: Db, user: User) =>
  db
    .select({ quantity: cartItems.quantity, dish: dishes, restaurant: restaurants })
    .from(carts)
    .innerJoin(cartItems, eq(cartItems.cart_id, carts.id))
    .innerJoin(dishes, eq(dishes.id, cartItems.dish_id))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurant_id))
    .where(eq(carts.user_id, user.id))
    .orderBy(asc(dishes.id));

async function describeCart(db: Db, user: User): Promise<Cart> {
  const rows = await linesOf(db, user);
  const restaurant = rows[0]?.restaurant;
  if (!restaurant) return { lines: [], total: 0, warnings: [] };

  const lines = rows.map(({ quantity, dish }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity,
    price: dish.price,
    line_total: dish.price * quantity,
  }));
  const eta_min = etaMin(Math.max(...rows.map((row) => row.dish.prep_minutes)), restaurant, user);
  return {
    restaurant: publicRestaurant(restaurant),
    lines,
    total: lines.reduce((sum, line) => sum + line.line_total, 0),
    eta_min,
    warnings:
      restaurant.city === user.city
        ? []
        : [`${restaurant.name} is in ${restaurant.city}, but the user is in ${user.city}: delivery takes about ${eta_min} minutes.`],
  };
}
