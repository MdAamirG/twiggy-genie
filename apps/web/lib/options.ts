// What the forms offer. Core decides what is accepted; a test in apps/api checks that the two agree.

/** Where a user is taken to be until they set a pin. */
export const CITY_CENTRES: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};
export const CITIES = Object.keys(CITY_CENTRES);

export const DIETS = { veg: "Vegetarian", jain: "Jain", eggetarian: "Vegetarian, but I eat eggs", nonveg: "I eat everything" };
/** The same in a word or two. */
export const DIET_NAMES = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Eats everything" };

export const ALLERGENS = {
  peanut: "Peanut",
  tree_nut: "Tree nuts",
  dairy: "Milk and dairy",
  gluten: "Gluten",
  egg: "Egg",
  soy: "Soy",
  fish: "Fish",
  shellfish: "Shellfish",
};

export const CUISINES = ["South Indian", "North Indian", "Chinese", "Street Food", "Healthy", "Seafood", "Biryani", "Desserts"];

/** Public logins, also listed in the README. */
export const DEMO_USERS = [
  { email: "veg@example.com", password: "twiggy-veg-demo", name: "Vegetarian", about: "No peanuts, ₹500 budget, Bengaluru" },
  { email: "jain@example.com", password: "twiggy-jain-demo", name: "Jain", about: "₹600 budget, Mumbai" },
  { email: "nonveg@example.com", password: "twiggy-nonveg-demo", name: "Non-vegetarian", about: "₹1,000 budget, Delhi" },
];

export const isDemo = ({ email }: { email: string | null }) => DEMO_USERS.some((user) => user.email === email);
/** An account from Quick start (D125). Nobody knows its password. */
export const isGuest = ({ email }: { email: string | null }) => /^guest-.+@twiggy\.test$/.test(email ?? "");
export const DEMO_NOTE = "Shared demo account: don’t enter real details. Orders are cleared daily.";
