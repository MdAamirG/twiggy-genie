/** Why each demo user, by their email, can't have a dish. */
type NotFor = Record<string, string>;
const [VEG, JAIN] = ["veg@example.com", "jain@example.com"];
const MEAT = { [VEG]: "not vegetarian", [JAIN]: "not Jain" };
const PEANUT = { [VEG]: "has peanuts" };
const NOT_JAIN = { [JAIN]: "not Jain" };

/**
 * The dishes on the landing page, and what keeps a demo user from one. A copy, so that visitors see it at once. A test in apps/api checks
 * it against the dataset and the real allergy rules.
 */
export const WALL: { name: string; not_for?: NotFor }[] = [
  { name: "Mysore Masala Dosa", not_for: NOT_JAIN },
  { name: "Butter Chicken", not_for: MEAT },
  { name: "Gulab Jamun", not_for: NOT_JAIN },
  { name: "Paneer Butter Masala" },
  { name: "Bhel Puri", not_for: { ...PEANUT, ...NOT_JAIN } },
  { name: "Idli Sambar" },
  { name: "Hyderabadi Chicken Biryani", not_for: MEAT },
  { name: "Lemon Rice", not_for: PEANUT },
  { name: "Quinoa Salad" },
  { name: "Vada Pav", not_for: { ...PEANUT, ...NOT_JAIN } },
  { name: "Rasmalai" },
  { name: "Crab Masala", not_for: MEAT },
  { name: "Medu Vada" },
  { name: "Chole Bhature", not_for: NOT_JAIN },
  { name: "Fish Fry", not_for: MEAT },
  { name: "Pani Puri", not_for: NOT_JAIN },
];

/** What Genie finds in the landing page's example, as it does for the vegetarian demo user. */
export const SAMPLE_ORDER = {
  restaurant: { id: "R085", name: "Sweet Corner 85" },
  dish: { id: "D2114", name: "Mysore Masala Dosa (Regular)", price: 272, spice_level: 4, eta_min: 27 },
  request: "Something spicy under ₹300",
};
