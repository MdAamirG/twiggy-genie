import { asc, type Db, dishes, eq, restaurants } from "@twiggy/db";
import { z } from "zod";
import { AppError, parse } from "./errors.ts";

export const getMenuInput = z.object({
  restaurant_id: z.string().describe("Restaurant id, for example R001"),
});

export const getMenuOutput = z.object({
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    rating: z.number(),
    is_open: z.boolean().describe("Whether the restaurant takes orders now"),
    open_hours: z.string().describe("Listed hours, IST. For information only"),
    price_band: z.number(),
  }),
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
    }),
  ),
});

/** Works for restaurants that aren't orderable too: reading a menu is always allowed. */
export async function getMenu(db: Db, input: unknown): Promise<z.output<typeof getMenuOutput>> {
  const { restaurant_id } = parse(getMenuInput, input);
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurant_id));
  if (!restaurant) throw new AppError("RESTAURANT_NOT_FOUND", `There is no restaurant with id ${restaurant_id}.`);

  // The output schema drops every column it doesn't list, including the untrusted description.
  return getMenuOutput.parse({
    restaurant,
    dishes: await db.select().from(dishes).where(eq(dishes.restaurant_id, restaurant_id)).orderBy(asc(dishes.id)),
  });
}
