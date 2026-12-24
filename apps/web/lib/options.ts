// What the forms offer. Core decides what is accepted; a test in apps/api checks that the two agree.

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

export const DIETS = { veg: "Vegetarian", jain: "Jain", eggetarian: "Vegetarian, but I eat eggs", nonveg: "I eat everything" };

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
export const DEMO_NOTE = "Shared demo account: don’t enter real details. Orders are cleared daily.";
