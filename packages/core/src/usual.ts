import { and, asc, desc, dishes, eq, isNull, orderItems, orders, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { blockedReason } from "./dietary.ts";
import { eaterOf } from "./eater.ts";
import { isOrderable } from "./hours.ts";
import { publicRestaurant, restaurantOutput } from "./restaurant.ts";

export const usualInput = z.object({});

export const usualOutput = z.object({
  usual: z
    .object({
      restaurant: restaurantOutput,
      lines: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), price: z.number(), line_total: z.number() })),
      total: z.number().describe("Rupees, at today's prices"),
    })
    .optional()
    .describe("Missing when the user has none, or when it can't be ordered now"),
});

/**
 * The dishes that are in at least two of the user's orders from one restaurant (D81). Cancelled orders and group orders don't count. If several restaurants
 * qualify, the one with the most orders wins, then the latest one. It is offered only as far as it can be ordered today.
 */
export async function usualOrder(ctx: Context): Promise<z.output<typeof usualOutput>> {
  const { db, user } = ctx;
  const rows = await db
    .select({ order_id: orders.id, quantity: orderItems.quantity, dish: dishes, restaurant: restaurants })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.order_id, orders.id))
    .innerJoin(dishes, eq(dishes.id, orderItems.dish_id))
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurant_id))
    .where(and(eq(orders.user_id, user.id), isNull(orders.cancelled_at), isNull(orders.group_id)))
    .orderBy(desc(orders.placed_at), asc(dishes.id));

  const favourites = [...Map.groupBy(rows, ({ restaurant }) => restaurant.id).values()] // the latest restaurant first
    .map((its) => ({
      restaurant: its[0]!.restaurant,
      orders: new Set(its.map(({ order_id }) => order_id)).size,
      // The first row of a dish is from the latest order that had it.
      lines: [...Map.groupBy(its, ({ dish }) => dish.id).values()].flatMap((same) => (same.length > 1 ? [same[0]!] : [])),
    }))
    .filter(({ lines }) => lines.length > 0)
    .sort((a, b) => b.orders - a.orders); // keeps the order between equals
  const favourite = favourites[0];
  if (!favourite || favourite.restaurant.city !== user.city || !isOrderable(favourite.restaurant, ctx)) return {};

  const eater = await eaterOf(db, user);
  const lines = favourite.lines
    .filter(({ dish }) => !blockedReason(dish, eater))
    .map(({ dish, quantity }) => ({ dish_id: dish.id, name: dish.name, quantity, price: dish.price, line_total: dish.price * quantity }))
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id));
  if (lines.length === 0) return {};
  return { usual: { restaurant: publicRestaurant(favourite.restaurant), lines, total: lines.reduce((sum, { line_total }) => sum + line_total, 0) } };
}
