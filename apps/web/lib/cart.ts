/** The parts of the API's cart and preview that the pages show. */
export type Cart = {
  restaurant?: { name: string };
  lines: { dish_id: string; name: string; quantity: number; price: number; line_total: number; blocked_reason?: string }[];
  total: number;
  exclusions?: string[];
};
export type Preview = Cart & { confirmation_id: string; eta_min: number; address: string };

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;
