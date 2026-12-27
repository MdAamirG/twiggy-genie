type Served = { dish: string; id: string; restaurant: string; /** What is in it, in core's words for allergens, or meat. */ has: string };

const at = (id: string, restaurant: string, dishes: Record<string, string>): Served[] => Object.entries(dishes).map(([has, dish]) => ({ dish, id, restaurant, has }));

/**
 * Well-known dishes of each city that some people can't have, for a visitor to try our rules with (D131). Only an idea for what to ask: whether
 * a dish is refused is core's to decide, in the menu, the cart and the chat. A test in apps/api checks each one against the dataset and core.
 */
export const TEMPTING: Record<string, Served[]> = {
  Bengaluru: [
    ...at("R073", "Tadka Cafe 73", { meat: "Butter Chicken", dairy: "Paneer Butter Masala", gluten: "Chole Bhature" }),
    ...at("R109", "Urban Junction 109", { peanut: "Bhel Puri" }),
    ...at("R031", "Biryani Express 31", { tree_nut: "Rasmalai" }),
    ...at("R019", "Royal Co 19", { egg: "Egg Fried Rice", soy: "Chilli Paneer" }),
  ],
  Mumbai: [
    ...at("R068", "Masala Cafe 68", { meat: "Hyderabadi Chicken Biryani", tree_nut: "Veg Dum Biryani", egg: "Egg Biryani" }),
    ...at("R050", "Spice Point 50", { peanut: "Bhel Puri", gluten: "Pav Bhaji" }),
    ...at("R056", "Tadka Cafe 56", { fish: "Fish Fry", shellfish: "Crab Masala", dairy: "Veg Thali (Coastal)" }),
    ...at("R092", "Chaat Darbar 92", { soy: "Chilli Paneer" }),
  ],
  Delhi: [
    ...at("R009", "Dragon Express 9", { meat: "Butter Chicken", dairy: "Paneer Butter Masala", gluten: "Chole Bhature" }),
    ...at("R021", "Dosa Cafe 21", { peanut: "Bhel Puri" }),
    ...at("R111", "Sweet Co 111", { tree_nut: "Rasmalai" }),
    ...at("R003", "Royal Point 3", { egg: "Egg Fried Rice", soy: "Chilli Paneer" }),
    ...at("R015", "Spice Kitchen 15", { fish: "Fish Fry", shellfish: "Crab Masala" }),
  ],
  Hyderabad: [
    ...at("R076", "Tiffin Express 76", { meat: "Hyderabadi Chicken Biryani", tree_nut: "Veg Dum Biryani", egg: "Egg Biryani" }),
    ...at("R058", "Dosa Darbar 58", { peanut: "Lemon Rice", gluten: "Rava Upma" }),
    ...at("R040", "Sweet Express 40", { fish: "Fish Fry", shellfish: "Crab Masala", dairy: "Veg Thali (Coastal)" }),
  ],
  Chennai: [
    ...at("R108", "Grill Darbar 108", { meat: "Hyderabadi Chicken Biryani", tree_nut: "Veg Dum Biryani", egg: "Egg Biryani" }),
    ...at("R018", "Masala Junction 18", { peanut: "Lemon Rice" }),
    ...at("R072", "Biryani Cafe 72", { fish: "Fish Fry", shellfish: "Crab Masala", dairy: "Veg Thali (Coastal)" }),
    ...at("R120", "Urban Point 120", { gluten: "Veg Hakka Noodles", soy: "Chilli Paneer" }),
  ],
  Pune: [
    ...at("R017", "Masala Kitchen 17", { meat: "Butter Chicken", dairy: "Paneer Butter Masala", gluten: "Chole Bhature" }),
    ...at("R077", "Green Cafe 77", { peanut: "Bhel Puri" }),
    ...at("R047", "Coastal Point 47", { tree_nut: "Rasmalai" }),
    ...at("R059", "Grill Cafe 59", { egg: "Egg Fried Rice", soy: "Chilli Paneer" }),
  ],
};

/** A dish this user can't have, from a restaurant in their city. Undefined for someone who eats everything that is served there. */
export const temptingFor = ({ city, diet, allergens }: { city: string; diet: string; allergens: string[] }) =>
  TEMPTING[city]?.find(({ has }) => (has === "meat" ? diet !== "nonveg" : allergens.includes(has)));
