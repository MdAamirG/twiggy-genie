/** Why each demo user, by their email, can't have a dish. */
type NotFor = Record<string, string>;
const [VEG, JAIN] = ["veg@example.com", "jain@example.com"];
const MEAT = { [VEG]: "not vegetarian", [JAIN]: "not Jain" };

/**
 * The dishes on the landing page, and what keeps a demo user from one. Most suit everyone, and each demo user with a rule has two or three they
 * can't have (D133). A copy, so that visitors see it at once. A test in apps/api checks it against the dataset and the real allergy rules.
 */
export const WALL: { name: string; not_for?: NotFor }[] = [
  { name: "Paneer Butter Masala" },
  { name: "Idli Sambar" },
  { name: "Rasmalai" },
  { name: "Quinoa Salad" },
  { name: "Medu Vada" },
  { name: "Fruit Custard" },
  { name: "Jeera Rice" },
  { name: "Sprouts Chaat" },
  { name: "Butter Chicken", not_for: MEAT },
  { name: "Hyderabadi Chicken Biryani", not_for: MEAT },
  { name: "Lemon Rice", not_for: { [VEG]: "has peanuts" } },
  { name: "Mysore Masala Dosa", not_for: { [JAIN]: "not Jain" } },
];

/** What Genie finds in the landing page's example, as it does for the vegetarian demo user. */
export const SAMPLE_ORDER = {
  restaurant: { id: "R085", name: "Sweet Corner 85" },
  dish: { id: "D2114", name: "Mysore Masala Dosa (Regular)", price: 272, spice_level: 4, eta_min: 27 },
  request: "Something spicy under ₹300",
};
