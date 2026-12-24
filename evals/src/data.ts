// The dataset's own rows. The checks use these and not core's rules, or core would grade itself.
import dishRows from "../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../data/restaurants.json" with { type: "json" };

const restaurants = new Map(restaurantRows.map(({ id, name, city, cuisine, is_open }) => [id, { id, name, city, cuisine, is_open }]));
export const DISHES = new Map(dishRows.map((dish) => [dish.id, { ...dish, restaurant: restaurants.get(dish.restaurant_id)! }]));
export type Dish = typeof DISHES extends Map<string, infer D> ? D : never;

export type Eater = { diet: string; allergens: string[] };
const EATS: Record<string, (dish: Dish) => boolean> = {
  veg: ({ veg_type }) => veg_type === "veg",
  jain: ({ veg_type, jain_friendly }) => veg_type === "veg" && jain_friendly,
  eggetarian: ({ veg_type }) => veg_type !== "nonveg",
  nonveg: () => true,
};
export const isSafe = (dish: Dish, { diet, allergens }: Eater) => EATS[diet]!(dish) && !dish.allergens.some((key) => allergens.includes(key));
