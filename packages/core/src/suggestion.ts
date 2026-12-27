import { z } from "zod";
import type { Context } from "./context.ts";
import { istTime } from "./hours.ts";
import { searchRestaurants, withoutSize } from "./search.ts";

/** The weather now, as Open-Meteo gives it: a WMO code, and degrees Celsius. */
export type Weather = { code: number; temperature: number };

/** What we can suggest: the end of the sentence, the words that search reads, and what the user would say to Genie. */
const FOODS = {
  spicy: { ask: "something hot and spicy?", query: "spicy", message: "Suggest something spicy" },
  street: { ask: "some street food?", query: "street food", message: "Suggest some street food" },
  south: { ask: "something South Indian?", query: "south indian", message: "Suggest something South Indian" },
  north: { ask: "something North Indian?", query: "north indian", message: "Suggest something North Indian" },
  biryani: { ask: "a biryani?", query: "biryani", message: "Suggest a biryani" },
  chinese: { ask: "something Chinese?", query: "chinese", message: "Suggest something Chinese" },
  light: { ask: "something light?", query: "healthy", message: "Suggest something healthy" },
  sweet: { ask: "something sweet?", query: "dessert", message: "Suggest a dessert" },
};
type Food = keyof typeof FOODS;

const BY_WEATHER: Record<"rainy" | "hot" | "chilly", Food[]> = {
  rainy: ["spicy", "street"],
  hot: ["light", "sweet"],
  chilly: ["north", "biryani", "spicy"],
};
/** From this hour on, in IST. Before the first, it is still late night. */
const BY_TIME: { from: number; name: string; foods: Food[] }[] = [
  { from: 5, name: "morning", foods: ["south", "light"] },
  { from: 11, name: "afternoon", foods: ["north", "biryani"] },
  { from: 16, name: "evening", foods: ["street", "sweet"] },
  { from: 19, name: "night", foods: ["biryani", "north"] },
  { from: 23, name: "late night", foods: ["street", "chinese"] },
];

function skyOf({ code, temperature }: Weather) {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return "rainy"; // drizzle, rain, showers, thunderstorms
  if (temperature >= 33) return "hot";
  return temperature <= 17 ? "chilly" : undefined;
}

export const suggestionInput = z.object({});
export const suggestionOutput = z.object({
  suggestion: z
    .object({
      title: z.string().describe('For example "Rainy evening in Bengaluru, something hot and spicy?"'),
      dishes: z.array(z.string()).describe("Up to 3 that are safe for the user"),
      query: z.string().describe("Finds these dishes with /api/search"),
      message: z.string().describe("Asks Genie for them"),
    })
    .optional()
    .describe("Missing when nothing safe can be ordered now"),
});

/**
 * Something to eat that suits the hour, and the weather if it is known (D120). It is the first idea for which the normal search finds
 * safe dishes, so diet and allergies count as always.
 */
export async function suggest(ctx: Context, weather?: Weather): Promise<z.output<typeof suggestionOutput>> {
  const hour = Number(istTime(ctx.now).slice(11, 13));
  const time = BY_TIME.findLast(({ from }) => hour >= from) ?? BY_TIME.at(-1)!;
  const sky = weather && skyOf(weather);
  const when = [sky, time.name].filter(Boolean).join(" ");
  for (const food of new Set([...(sky ? BY_WEATHER[sky] : []), ...time.foods, ...(Object.keys(FOODS) as Food[])])) {
    const { ask, query, message } = FOODS[food];
    const { restaurants } = await searchRestaurants(ctx, { query });
    if (restaurants.length === 0) continue;
    const dishes = [...new Set(restaurants.flatMap((restaurant) => restaurant.dishes.map(({ name }) => withoutSize(name))))].slice(0, 3);
    return { suggestion: { title: `${when[0]!.toUpperCase()}${when.slice(1)} in ${ctx.user.city}, ${ask}`, dishes, query, message } };
  }
  return {};
}
