import type { restaurants } from "@twiggy/db";
import { z } from "zod";
import { cleanDescription } from "./sanitiser.ts";

export const restaurantOutput = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  rating: z.number(),
  is_open: z.boolean().describe("Whether the restaurant takes orders now"),
  open_hours: z.string().describe("Listed hours, IST. For information only"),
  price_band: z.number(),
});

/** A restaurant as any output may show it. The schema drops every other column. */
export const publicRestaurant = (row: typeof restaurants.$inferSelect) =>
  restaurantOutput.parse({ ...row, description: cleanDescription(row) });
