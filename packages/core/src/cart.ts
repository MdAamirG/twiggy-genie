import { and, asc, auditLog, cartItems, carts, type Db, dishes, eq, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { type Allergen, blockedReason, type Eater, toExclusions } from "./dietary.ts";
import { eaterOf } from "./eater.ts";
import { AppError, idText, parse } from "./errors.ts";
import { etaMin } from "./eta.ts";
import { isOrderable } from "./hours.ts";
import { publicRestaurant, restaurantOutput } from "./restaurant.ts";
import type { User } from "./tokens.ts";

export const MAX_QUANTITY = 20;

export const exclude_allergens = z
  .array(z.string())
  .default([])
  .describe("Every allergy the user has mentioned, and every allergen to avoid (\"no nuts\", \"no dairy\"), in their words. Applies to the whole cart. \"No paneer\" or \"no chicken\" is a matter of taste: put it in the search query instead");

export const addToCartInput = z.object({
  dish_id: idText().describe("Dish id, for example D0001"),
  // The limits are checked below, because going over them has its own error code.
  quantity: z.number().int().default(1).describe(`At most ${MAX_QUANTITY} of a dish in the cart. 0 with mode "set" removes it`),
  mode: z.enum(["add", "set"]).default("add").describe('"add" adds to the quantity in the cart; "set" replaces it'),
  exclude_allergens,
  replace_cart: z
    .boolean()
    .default(false)
    .describe("Empty the cart first if it holds another restaurant's dishes. Only after the user agrees"),
});

export const swapDishInput = z.object({
  old_dish_id: idText().describe("The dish in the cart that goes"),
  new_dish_id: idText().describe("The dish that takes its place"),
});
export type SwapDish = z.output<typeof swapDishInput>;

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
      blocked_reason: z.string().optional().describe("Why this dish can no longer be ordered. It must be removed first"),
    }),
  ),
  total: z.number().describe("Rupees"),
  exclusions: z.array(z.string()).describe("Allergens said in chat that this cart refuses, besides those in the profile"),
  eta_min: z.number().optional().describe("Minutes until delivery if ordered now"),
  warnings: z.array(z.string()).describe("Tell the user"),
});
export type Cart = z.output<typeof cartOutput>;

type Item = { dish: typeof dishes.$inferSelect; restaurant: typeof restaurants.$inferSelect };
export type Line = Item & { quantity: number };
type Args = z.output<typeof addToCartInput>;

/**
 * Adds a dish or sets its quantity. A refused dish is written to the audit log and leaves the lines as they were, but
 * allergies said in the call are kept either way, or the next unsafe dish would get in.
 */
export async function addToCart(ctx: Context, input: unknown): Promise<Cart> {
  const { db, user, now, source } = ctx;
  const args = parse(addToCartInput, input);
  const said = toExclusions(args.exclude_allergens);

  const result = await db.transaction(async (tx) => {
    // Writing the row also locks it, so that two calls at once can't both pass the checks.
    const [cart] = await tx
      .insert(carts)
      .values({ user_id: user.id, updated_at: now })
      .onConflictDoUpdate({ target: carts.user_id, set: { updated_at: now } })
      .returning();
    const cart_id = cart!.id;
    const eater = await eaterOf(tx, user, said);
    const before = await linesOf(tx, user);
    const [item] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
      .where(eq(dishes.id, args.dish_id));

    const current = before[0]?.restaurant;
    const switching = !isRemoval(args) && current !== undefined && current.id !== item?.restaurant.id;
    const refused = refusal(ctx, args, item, before, eater);

    if (refused) {
      if (item) {
        await tx.insert(auditLog).values({
          user_id: user.id,
          source,
          action: "add_to_cart",
          decision: "blocked",
          reason: `${refused.code}: ${refused.message}`,
          subject_id: args.dish_id,
          created_at: now,
        });
      }
    } else if (isRemoval(args)) {
      await tx.delete(cartItems).where(and(eq(cartItems.cart_id, cart_id), eq(cartItems.dish_id, args.dish_id)));
    } else {
      if (switching) await tx.delete(cartItems).where(eq(cartItems.cart_id, cart_id));
      const quantity = newQuantity(args, before);
      await tx
        .insert(cartItems)
        .values({ cart_id, dish_id: args.dish_id, quantity })
        .onConflictDoUpdate({ target: [cartItems.cart_id, cartItems.dish_id], set: { quantity } });
    }

    // Emptying the cart ends its exclusions, except those said just now (D29, D42).
    const after = await linesOf(tx, user);
    const emptied = before.length > 0 && !refused && (switching || after.length === 0);
    const exclusions = emptied ? said : [...eater.exclusions];
    if (after.length === 0 && exclusions.length === 0) await tx.delete(carts).where(eq(carts.id, cart_id));
    else await tx.update(carts).set({ exclude_allergens: exclusions }).where(eq(carts.id, cart_id));
    if (refused) return refused;

    const view = describeCart(ctx, after, await eaterOf(tx, user));
    if (switching) {
      const removed = before.map((line) => `${line.quantity} × ${line.dish.name}`).join(", ");
      view.warnings.push(`Removed from the cart: ${removed}, from ${current.name}.`);
    }
    const ended = eater.exclusions.filter((key) => !view.exclusions.includes(key));
    view.warnings.push(...endedWarning(ended));
    return view;
  });

  if (result instanceof AppError) throw result;
  return result;
}

/** Core takes the removal of a dish that isn't there as done. Genie must hear of it, or it believes that the old dish is gone (D94). */
export function notInCart(dish_id: string, lines: { dish_id: string; name: string }[]) {
  const held = lines.map((line) => `${line.name} (${line.dish_id})`).join(", ");
  return new AppError("NOT_IN_CART", `${dish_id} isn't in the cart, so nothing was changed. ${held ? `The cart holds ${held}.` : "The cart is empty."}`);
}

/** Puts one dish in another's place, in the same quantity: both or neither. For Genie only, so it isn't on /mcp (D96). */
export async function swapDish(ctx: Context, { old_dish_id, new_dish_id, exclude_allergens }: SwapDish & { exclude_allergens: string[] }): Promise<Cart> {
  if (old_dish_id === new_dish_id) throw new AppError("VALIDATION_ERROR", "Both ids are the same dish. Pass the new dish's id as new_dish_id.");
  const result = await ctx.db.transaction(async (db) => {
    await db.select().from(carts).where(eq(carts.user_id, ctx.user.id)).for("update"); // so that the quantity can't change in between
    const lines = await linesOf(db, ctx.user);
    const quantity = quantityOf(lines, old_dish_id);
    if (quantity === 0) return notInCart(old_dish_id, lines.map(({ dish }) => ({ dish_id: dish.id, name: dish.name })));
    try {
      await addToCart({ ...ctx, db }, { dish_id: new_dish_id, quantity, exclude_allergens });
    } catch (error) {
      if (error instanceof AppError) return error; // not thrown here, which would undo its line in the audit log
      throw error;
    }
    return addToCart({ ...ctx, db }, { dish_id: old_dish_id, mode: "set", quantity: 0 });
  });
  if (result instanceof AppError) throw result;
  return result;
}

/** Keeps allergies said in chat on the cart, even an empty one. On its own, so that a refusal that follows can't undo it. */
export const keepExclusions = ({ db, user, now }: Pick<Context, "db" | "user" | "now">, said: Allergen[]) =>
  db.transaction(async (tx) => {
    await tx
      .insert(carts)
      .values({ user_id: user.id, updated_at: now })
      .onConflictDoUpdate({ target: carts.user_id, set: { updated_at: now } }); // locks the row
    const { exclusions } = await eaterOf(tx, user, said);
    await tx.update(carts).set({ exclude_allergens: [...exclusions] }).where(eq(carts.user_id, user.id));
  });

/** For a new chat with Genie. An empty cart may still hold allergies said in an earlier one; a cart with food keeps them (D51). */
export const forgetExclusions = ({ db, user }: Pick<Context, "db" | "user">) =>
  db.transaction(async (tx) => {
    const [cart] = await tx.select().from(carts).where(eq(carts.user_id, user.id)).for("update");
    if (cart && (await linesOf(tx, user)).length === 0) await tx.delete(carts).where(eq(carts.id, cart.id));
  });

export async function viewCart(ctx: Context, input: unknown): Promise<Cart> {
  parse(viewCartInput, input);
  const [lines, eater] = await Promise.all([linesOf(ctx.db, ctx.user), eaterOf(ctx.db, ctx.user)]);
  return describeCart(ctx, lines, eater);
}

export const restaurantOf = async (db: Db, dishId: string) =>
  (await db.select({ id: dishes.restaurant_id }).from(dishes).where(eq(dishes.id, dishId)))[0]?.id;

/** Emptying a cart ends its exclusions, so an assistant must be told to say them again. */
export const endedWarning = (exclusions: string[]) =>
  exclusions.length === 0
    ? []
    : [
        `The old cart is gone, and with it these exclusions: ${exclusions.join(", ")}. If the user still has to avoid them, ` +
          "pass them in exclude_allergens with the next dish.",
      ];

/** Refuses a cart that can't be ordered as it is, naming every blocked line at once. */
export function requireNoBlockedLines(cart: Cart) {
  const blocked = cart.lines.flatMap(({ dish_id, name, blocked_reason }) =>
    blocked_reason ? [{ dish_id, name, blocked_reason }] : [],
  );
  if (blocked.length === 0) return;
  const list = blocked.map((line) => `${line.name} (${line.dish_id}): ${line.blocked_reason}`).join(" ");
  throw new AppError("CART_BLOCKED", `Some dishes in the cart can't be ordered. Remove them first. ${list}`, { blocked });
}

/** Skips every check but the dish's id, or a dish that became unsafe or closed would be stuck in the cart. */
const isRemoval = ({ mode, quantity }: Args) => mode === "set" && quantity === 0;

const quantityOf = (lines: Line[], dishId: string) => lines.find((line) => line.dish.id === dishId)?.quantity ?? 0;

const newQuantity = ({ mode, quantity, dish_id }: Args, lines: Line[]) =>
  mode === "set" ? quantity : quantityOf(lines, dish_id) + quantity;

const closedReason = (restaurant: Line["restaurant"], ctx: Context) =>
  isOrderable(restaurant, ctx) ? undefined : `${restaurant.name} isn't taking orders now.`;

/** Why this person can't have that many of a dish, in any cart. Undefined if they can. */
export function dishRefusal(ctx: Context, { dish_id, quantity }: Pick<Args, "dish_id" | "quantity">, item: Item | undefined, eater: Eater) {
  if (!item) return new AppError("DISH_NOT_FOUND", `There is no dish with id ${dish_id}.`);
  if (quantity < 1) {
    return new AppError("INVALID_QUANTITY", 'Quantity must be 1 or more. To remove a dish, use mode "set" with quantity 0.');
  }
  const { dish, restaurant } = item;
  // Safety comes before the restaurant, so that nobody offers to switch to a dish the user can't have.
  const reason = blockedReason(dish, eater);
  if (reason) {
    const hasAllergen = blockedReason(dish, { ...eater, diet: "nonveg" }) !== undefined;
    return new AppError(hasAllergen ? "ALLERGEN_BLOCKED" : "DIET_BLOCKED", `${dish.name} isn't safe for this user. ${reason}`);
  }
  const closed = closedReason(restaurant, ctx);
  return closed ? new AppError("RESTAURANT_CLOSED", closed) : undefined;
}

/** Why the call can't be done, or undefined. Changes nothing itself. */
function refusal(ctx: Context, args: Args, item: Item | undefined, lines: Line[], eater: Eater) {
  if (item && isRemoval(args)) return undefined;
  const refused = dishRefusal(ctx, args, item, eater);
  if (refused) return refused;

  const { dish, restaurant } = item!;
  const current = lines[0]?.restaurant;
  if (current && current.id !== restaurant.id && !args.replace_cart) {
    return new AppError(
      "DIFFERENT_RESTAURANT",
      `The cart has dishes from ${current.name}, and ${dish.name} is from ${restaurant.name}. An order can only have one ` +
        "restaurant. Ask the user whether to empty the cart; if they agree, call again with replace_cart true.",
      {
        cart: {
          restaurant: current.name,
          cuisine: current.cuisine,
          dishes: lines.map((line) => `${line.quantity} × ${line.dish.name}`).join(", "),
        },
        dish: { id: dish.id, name: dish.name, price: dish.price, restaurant_id: restaurant.id, restaurant: restaurant.name, cuisine: restaurant.cuisine },
      },
    );
  }
  const total = newQuantity(args, lines);
  if (total > MAX_QUANTITY) {
    return new AppError(
      "INVALID_QUANTITY",
      `At most ${MAX_QUANTITY} of a dish can be in the cart. It has ${quantityOf(lines, dish.id)} of ${dish.name}, and ` +
        `this would make it ${total}.`,
    );
  }
  return undefined;
}

export const linesOf = (db: Db, user: User): Promise<Line[]> =>
  db
    .select({ quantity: cartItems.quantity, dish: dishes, restaurant: restaurants })
    .from(carts)
    .innerJoin(cartItems, eq(cartItems.cart_id, carts.id))
    .innerJoin(dishes, eq(dishes.id, cartItems.dish_id))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurant_id))
    .where(eq(carts.user_id, user.id))
    .orderBy(asc(dishes.id));

/** The dishes are cooked together, so the slowest one decides. */
export const prepMinutes = (lines: Line[]) => Math.max(...lines.map((line) => line.dish.prep_minutes));

/** The cart as every tool shows it. Blocked lines are worked out each time, because hours and allergies change. */
export function describeCart(ctx: Context, rows: Line[], eater: Eater): Cart {
  const { user } = ctx;
  const exclusions = [...eater.exclusions];
  const restaurant = rows[0]?.restaurant;
  if (!restaurant) return { lines: [], total: 0, exclusions, warnings: [] };

  const lines = rows.map(({ quantity, dish }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity,
    price: dish.price,
    line_total: dish.price * quantity,
    blocked_reason: blockedReason(dish, eater) ?? closedReason(restaurant, ctx),
  }));
  const eta_min = etaMin(prepMinutes(rows), restaurant, user);
  const warnings: string[] = [];
  if (restaurant.city !== user.city) {
    warnings.push(
      `${restaurant.name} is in ${restaurant.city}, but the user is in ${user.city}: delivery takes about ${eta_min} minutes.`,
    );
  }
  const blocked = lines.filter((line) => line.blocked_reason);
  if (blocked.length > 0) {
    warnings.push(`Can't be ordered, and must be removed first: ${blocked.map((line) => line.name).join(", ")}.`);
  }
  return {
    restaurant: publicRestaurant(restaurant),
    lines,
    total: lines.reduce((sum, line) => sum + line.line_total, 0),
    eta_min,
    exclusions,
    warnings,
  };
}
