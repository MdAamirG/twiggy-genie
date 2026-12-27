import {
  browseInput, browseOutput,
  browseRestaurants,
  groupInput,
  groupItemInput,
  groupOutput,
  joinGroup,
  listOrders,
  listOrdersInput,
  listOrdersOutput,
  orderPeople,
  orderPeopleInput,
  orderPeopleOutput,
  placeGroup,
  placeGroupInput,
  placeOrderOutput,
  previewGroup,
  previewGroupInput,
  previewOrderOutput,
  setGroupItem,
  startGroup,
  startGroupInput,
  usualInput,
  usualOrder,
  usualOutput,
  viewGroup,
} from "@twiggy/core";
import { type Tool, TOOLS } from "./tools.ts";

type Route = { method: "GET" | "POST"; path: string; summary: string; status?: 201 };

/**
 * The shopping tools over REST (D46). A route's input is its path parameters or, without any, its JSON body. Search is a POST
 * so that it takes the same JSON as the tool, and allergies stay out of URLs, which end up in logs.
 */
const TOOL_ROUTES: (Route & { tool: keyof typeof TOOLS })[] = [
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

/** What only our own pages need, so that the tools stay as they are. The rules are core's, here too. */
const PAGE_ROUTES: (Route & Omit<Tool, "annotations">)[] = [
  {
    ...{ method: "POST", path: "/api/restaurants/search", summary: "Search for the home page" },
    description: "The same search as /api/search, but with up to 20 restaurants, which is all of a city.",
    ...{ input: browseInput, output: browseOutput, run: browseRestaurants },
  },
  {
    ...{ method: "GET", path: "/api/usual", summary: "See the user's usual order" },
    description: "The dishes the user has ordered at least twice from their favourite restaurant, if it can be ordered now. Add them with /api/cart/items.",
    ...{ input: usualInput, output: usualOutput, run: usualOrder },
  },
  {
    ...{ method: "GET", path: "/api/orders", summary: "List the user's orders" },
    description: "Those on their way first, then the latest 20 others, the newest first in each.",
    ...{ input: listOrdersInput, output: listOrdersOutput, run: listOrders },
  },
  {
    ...{ method: "GET", path: "/api/orders/:order_id/people", summary: "See who ordered what in a group order" },
    description: "The host first, then each guest with their own dishes. Only for the host, whose order it is.",
    ...{ input: orderPeopleInput, output: orderPeopleOutput, run: orderPeople },
  },
  {
    ...{ method: "POST", path: "/api/groups", summary: "Start a group order", status: 201 },
    description: "From one restaurant. Share the group_id: whoever has it can join and add dishes, for two hours or until it is ordered.",
    ...{ input: startGroupInput, output: groupOutput, run: startGroup },
  },
  {
    ...{ method: "GET", path: "/api/groups/:group_id", summary: "See a group order" },
    description: "Who added what. Before you join, only whose it is and from which restaurant.",
    ...{ input: groupInput, output: groupOutput, run: viewGroup },
  },
  {
    ...{ method: "POST", path: "/api/groups/:group_id/join", summary: "Join a group order" },
    description: "Joining twice changes nothing.",
    ...{ input: groupInput, output: groupOutput, run: joinGroup },
  },
  {
    ...{ method: "POST", path: "/api/groups/:group_id/items", summary: "Set how many of a dish you have in a group order" },
    description: "The dish is checked against your own diet and allergies. The host can also remove what others added.",
    ...{ input: groupItemInput, output: groupOutput, run: setGroupItem },
  },
  {
    ...{ method: "POST", path: "/api/groups/:group_id/preview", summary: "Preview a group order and get a confirmation" },
    description: "Only for the host.",
    ...{ input: previewGroupInput, output: previewOrderOutput, run: previewGroup },
  },
  {
    ...{ method: "POST", path: "/api/groups/:group_id/order", summary: "Place the previewed group order", status: 201 },
    description: "Only for the host, with the same rules as POST /api/orders.",
    ...{ input: placeGroupInput, output: placeOrderOutput, run: placeGroup },
  },
];

export const REST_ROUTES = [...TOOL_ROUTES.map(({ tool, ...route }) => ({ ...route, ...(TOOLS[tool] as Tool) })), ...PAGE_ROUTES];
