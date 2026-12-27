import type { ApiError } from "@/lib/api";

/** The parts of the API's cart and preview that the pages show. */
export type Cart = {
  restaurant?: { name: string };
  lines: { dish_id: string; name: string; quantity: number; price: number; line_total: number; blocked_reason?: string }[];
  total: number;
  exclusions?: string[];
  eta_min?: number;
};
export type Preview = Cart & { confirmation_id: string; eta_min: number; address: string; needs_acknowledgement?: boolean; acknowledgement_reasons?: string[] };
/** What places a previewed order. */
export type Consent = { confirmation_id: string; acknowledge_total?: number };

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export function countOf({ lines }: Pick<Cart, "lines">) {
  const count = lines.reduce((sum, { quantity }) => sum + quantity, 0);
  return `${count} ${count === 1 ? "item" : "items"}`;
}

/** Why the cart couldn't be changed, for a shopper. The API's own messages for this are written for a model (D83). */
export function refusalOf({ code, message }: ApiError, dish: string) {
  if (code === "ALLERGEN_BLOCKED" || code === "DIET_BLOCKED") return `${dish} isn’t safe for you, so it wasn’t added.`;
  if (code === "RESTAURANT_CLOSED") return "The restaurant isn’t taking orders now.";
  if (code === "INVALID_QUANTITY") return `You can order at most 20 of a dish, so ${dish} stays as it was.`;
  if (code === "DISH_NOT_FOUND") return `${dish} is no longer on the menu.`;
  return message;
}
