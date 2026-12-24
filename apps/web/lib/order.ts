import type { Cart } from "@/lib/cart";

export type Status = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
/** The parts of the API's order that the pages show. */
export type Order = Pick<Cart, "lines" | "total"> & {
  order_id: string;
  status: Status;
  placed_at: string;
  restaurant: { id: string; name: string };
  address: string;
  expected_delivery_at?: string;
  timeline: { status: Status; minute: number; reached: boolean; at?: string }[];
  simulation_note?: string;
  /** Only from the live stream, while the order is on its way. */
  route?: Route;
};
type Spot = { lat: number; lng: number };
export type Route = { from: Spot; to: Spot; city: string; approximate: boolean; leaves_at: string; arrives_at: string; now: string };

export const STATUS_NAMES: Record<Status, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Accepted by the restaurant",
  PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "On its way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/** One line for a new status. */
export function newsOf({ status, restaurant: { name } }: Pick<Order, "status" | "restaurant">) {
  if (status === "ACCEPTED") return `${name} has accepted your order.`;
  if (status === "PREPARING") return `${name} is preparing your food.`;
  if (status === "OUT_FOR_DELIVERY") return `Your food from ${name} is on its way.`;
  if (status === "DELIVERED") return `Your food from ${name} has been delivered.`;
  if (status === "CANCELLED") return `Your order from ${name} was cancelled.`;
  return `${name} has your order.`;
}

export const isActive = ({ status }: Pick<Order, "status">) => status !== "DELIVERED" && status !== "CANCELLED";
/** Core decides (D31). This only hides the button once it is no use. */
export const canCancel = ({ status }: Order) => isActive({ status }) && status !== "OUT_FOR_DELIVERY";

const IN_INDIA = { timeZone: "Asia/Kolkata" };
export const clockTime = (at: string | Date) => new Date(at).toLocaleTimeString("en-IN", { ...IN_INDIA, hour: "numeric", minute: "2-digit" });
export const day = (at: string) => new Date(at).toLocaleDateString("en-IN", { ...IN_INDIA, weekday: "short", day: "numeric", month: "short" });

/** When each stage happened, or will. Simulated orders run faster than their minutes, so the times lie between placing and arriving. */
export function stagesOf({ timeline, placed_at, expected_delivery_at }: Order) {
  const start = Date.parse(placed_at);
  const perMinute = expected_delivery_at ? (Date.parse(expected_delivery_at) - start) / timeline.at(-1)!.minute : 0;
  return timeline.map(({ status, minute, reached, at }) => ({ status, reached, at: new Date(at ?? start + minute * perMinute) }));
}
