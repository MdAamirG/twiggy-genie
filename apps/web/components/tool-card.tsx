import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { rupees } from "@/lib/cart";

type Priced = { lines?: { name: string; quantity: number }[]; total?: number };
/** The parts of our tools' results that a label uses. */
type Output = Priced & {
  error?: { code: string };
  restaurants?: unknown[];
  restaurant?: { name: string };
  status?: string;
};

const dishes = ({ lines = [], total }: Priced) =>
  lines.length > 0 ? `${lines.map((line) => `${line.quantity} × ${line.name}`).join(", ")}, ${rupees(total ?? 0)}` : "empty";
const statusOf = ({ status = "" }: Output) => status.toLowerCase().replaceAll("_", " ");

/** What each tool is doing, and what came of it. */
const LABELS: Record<string, [doing: string, done: (output: Output) => string]> = {
  search_restaurants: ["Searching", ({ restaurants = [] }) => `Searched: ${restaurants.length} ${restaurants.length === 1 ? "restaurant" : "restaurants"} found`],
  get_menu: ["Reading a menu", ({ restaurant }) => `Read the menu of ${restaurant?.name}`],
  add_to_cart: ["Updating the cart", (cart) => `Updated the cart: ${dishes(cart)}`],
  swap_dish: ["Swapping a dish", (cart) => `Swapped a dish: ${dishes(cart)}`],
  view_cart: ["Checking the cart", (cart) => `Checked the cart: ${dishes(cart)}`],
  preview_order: ["Preparing a preview", (preview) => `Prepared a preview: ${dishes(preview)}`],
  offer_dishes: ["Choosing dishes to offer", () => "Offered a choice"],
  ask_user: ["Asking you", () => "Asked you a question"],
  place_order: ["Placing the order", (order) => `Ordered: ${dishes(order)}`],
  track_order: ["Finding the order", (order) => `Found the order: ${statusOf(order)}`],
  cancel_order: ["Cancelling the order", (order) => `Order ${statusOf(order)}`],
};

/** Why a step was refused, for the user. The API's own message is written for the model, so it shows only in the opened card. */
const REFUSALS: Record<string, string> = {
  RESTAURANT_NOT_FOUND: "that restaurant wasn't found",
  DISH_NOT_FOUND: "that dish wasn't found",
  UNKNOWN_ALLERGEN: "Genie can't check for that allergy",
  DIET_BLOCKED: "it doesn't fit your diet",
  ALLERGEN_BLOCKED: "it isn't safe with your allergies",
  RESTAURANT_CLOSED: "the restaurant isn't taking orders now",
  DIFFERENT_RESTAURANT: "your cart has food from another restaurant",
  INVALID_QUANTITY: "that quantity isn't possible",
  CART_BLOCKED: "something in your cart can't be ordered",
  CART_EMPTY: "your cart is empty",
  ADDRESS_REQUIRED: "your profile has no address",
  CONFIRMATION_EXPIRED: "the preview had expired",
  CONFIRMATION_INVALID: "the preview was out of date",
  CONFIRMATION_USED: "it was already ordered",
  CART_CHANGED: "the cart had changed since the preview",
  ORDER_NOT_FOUND: "that order wasn't found",
  CANNOT_CANCEL: "it's too late to cancel",
  NOT_IN_CART: "that dish isn't in your cart",
  ASK_FIRST: "you decide which one",
  NOT_ASKED: "you didn't ask for that",
  RATE_LIMITED: "too many requests just now",
};

function labelOf(name: string, call: ToolUIPart | DynamicToolUIPart, running: boolean) {
  const [doing, done] = LABELS[name] ?? ["Working", () => "Done"];
  if (call.state === "output-available") {
    const output = call.output as Output;
    return output.error ? `${doing}: ${REFUSALS[output.error.code] ?? "that didn't work"}` : done(output);
  }
  return call.state === "output-error" || !running ? `${doing}: that didn't work` : `${doing}…`;
}

/** One step Genie took, which opens to show exactly what was asked and answered. */
export function ToolCard({ name, call, running }: { name: string; call: ToolUIPart | DynamicToolUIPart; running: boolean }) {
  return (
    <details className="rounded-lg border bg-card text-sm">
      <summary className="cursor-pointer rounded-lg px-3 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {labelOf(name, call, running)}
      </summary>
      <div className="space-y-2 border-t p-3">
        <p>
          Tool: <code>{name}</code>
        </p>
        <Json title="Asked" value={call.input} />
        {call.state === "output-available" && <Json title="Answered" value={call.output} />}
      </div>
    </details>
  );
}

const Json = ({ title, value }: { title: string; value: unknown }) => (
  <div>
    <p className="text-muted-foreground">{title}</p>
    <pre tabIndex={0} className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs">
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
);
