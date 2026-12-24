/**
 * One restaurant's menu for the landing page, and why a demo user can't have a dish, by their email. A copy, so that visitors see it at
 * once. A test in apps/api checks it against the dataset and the real allergy rules.
 */
export const SAMPLE_MENU: { id: string; name: string; dishes: { id: string; name: string; price: number; not_for?: Record<string, string> }[] } = {
  id: "R002",
  name: "Dosa Express 2",
  dishes: [
    { id: "D0032", name: "Mysore Masala Dosa", price: 272, not_for: { "jain@example.com": "not Jain" } },
    { id: "D0030", name: "Idli Sambar", price: 272 },
    { id: "D0031", name: "Lemon Rice", price: 272, not_for: { "veg@example.com": "has peanuts" } },
    { id: "D0026", name: "Chettinad Chicken", price: 272, not_for: { "veg@example.com": "not vegetarian", "jain@example.com": "not Jain" } },
    { id: "D0027", name: "Medu Vada", price: 341 },
  ],
};
