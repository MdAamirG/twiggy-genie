import type { TOOLS } from "./tools.ts";

type Route = { method: "GET" | "POST"; path: string; tool: keyof typeof TOOLS; summary: string; status?: 201 };

/**
 * The shopping tools over REST (D46). A route's input is its path parameters or, without any, its JSON body. Search is a POST
 * so that it takes the same JSON as the tool, and allergies stay out of URLs, which end up in logs.
 */
export const REST_ROUTES: Route[] = [
  { method: "POST", path: "/api/search", tool: "search_restaurants", summary: "Search for dishes and restaurants" },
  { method: "GET", path: "/api/restaurants/:restaurant_id/menu", tool: "get_menu", summary: "Read a menu" },
  { method: "GET", path: "/api/cart", tool: "view_cart", summary: "See the cart" },
  { method: "POST", path: "/api/cart/items", tool: "add_to_cart", summary: "Add, change or remove a dish" },
  { method: "POST", path: "/api/orders/preview", tool: "preview_order", summary: "Preview the order and get a confirmation" },
  { method: "POST", path: "/api/orders", tool: "place_order", summary: "Place the previewed order", status: 201 },
  { method: "GET", path: "/api/orders/latest", tool: "track_order", summary: "Track the latest order" },
  { method: "GET", path: "/api/orders/:order_id", tool: "track_order", summary: "Track an order" },
  { method: "POST", path: "/api/orders/:order_id/cancel", tool: "cancel_order", summary: "Cancel an order" },
];
