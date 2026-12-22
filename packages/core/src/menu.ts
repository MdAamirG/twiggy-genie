import { asc, dishes, eq, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { allergensOf, blockedReason } from "./dietary.ts";
import { AppError, idText, parse } from "./errors.ts";
import { eaterOf } from "./eater.ts";
import { etaMin } from "./eta.ts";
import { publicRestaurant, restaurantOutput } from "./restaurant.ts";

export const getMenuInput = z.object({
  restaurant_id: idText().describe("Restaurant id, for example R001"),
});

export const getMenuOutput = z.object({
  restaurant: restaurantOutput,
  dishes: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      veg_type: z.enum(dishes.veg_type.enumValues),
      jain_friendly: z.boolean(),
      spice_level: z.number().describe("0 (none) to 5 (very hot)"),
      allergens: z.array(z.string()),
      price: z.number().describe("Rupees"),
      prep_minutes: z.number(),
      rating: z.number(),
      safe_for_you: z.boolean().describe("Whether the dish fits this user's diet and allergies"),
      blocked_reason: z.string().optional().describe("Why the dish isn't safe for this user"),
      eta_min: z.number().describe("Minutes until delivery if ordered now"),
    }),
  ),
});

/** Works for restaurants that aren't orderable too: reading a menu is always allowed. */
export async function getMenu({ db, user }: Context, input: unknown): Promise<z.output<typeof getMenuOutput>> {
  const { restaurant_id } = parse(getMenuInput, input);
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurant_id));
  if (!restaurant) throw new AppError("RESTAURANT_NOT_FOUND", `There is no restaurant with id ${restaurant_id}.`);

  const [eater, rows] = await Promise.all([
    eaterOf(db, user),
    db.select().from(dishes).where(eq(dishes.restaurant_id, restaurant_id)).orderBy(asc(dishes.id)),
  ]);

  return getMenuOutput.parse({
    restaurant: publicRestaurant(restaurant),
    dishes: rows.map((row) => {
      const blocked_reason = blockedReason(row, eater);
      return {
        ...row,
        allergens: allergensOf(row),
        safe_for_you: !blocked_reason,
        blocked_reason,
        eta_min: etaMin(row.prep_minutes, restaurant, user),
      };
    }),
  });
}
