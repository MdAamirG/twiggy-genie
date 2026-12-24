import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { ChevronRight } from "lucide-react";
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

/** What each tool is doing, what came of it, and what it couldn't do. */
const LABELS: Record<string, [doing: string, done: (output: Output) => string, failed: string]> = {
  search_restaurants: ["Searching", ({ restaurants = [] }) => `Searched: ${restaurants.length} ${restaurants.length === 1 ? "restaurant" : "restaurants"} found`, "Couldn't search"],
  get_menu: ["Reading a menu", ({ restaurant }) => `Read the menu of ${restaurant?.name}`, "Couldn't read the menu"],
  add_to_cart: ["Updating the cart", (cart) => `Updated the cart: ${dishes(cart)}`, "Couldn't update the cart"],
  swap_dish: ["Swapping a dish", (cart) => `Swapped a dish: ${dishes(cart)}`, "Couldn't swap the dish"],
  view_cart: ["Checking the cart", (cart) => `Checked the cart: ${dishes(cart)}`, "Couldn't check the cart"],
  preview_order: ["Preparing a preview", (preview) => `Prepared a preview: ${dishes(preview)}`, "Couldn't prepare a preview"],
  offer_dishes: ["Choosing dishes to offer", () => "Offered a choice", "Couldn't offer dishes"],
  ask_user: ["Asking you", () => "Asked you a question", "Couldn't ask you"],
  place_order: ["Placing the order", (order) => `Ordered: ${dishes(order)}`, "Didn't place the order"],
  track_order: ["Finding the order", (order) => `Found the order: ${statusOf(order)}`, "Couldn't find the order"],
  cancel_order: ["Cancelling the order", (order) => `Order ${statusOf(order)}`, "Couldn't cancel the order"],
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
  const [doing, done, failed] = LABELS[name] ?? ["Working", () => "Done", "Something went wrong"];
  if (call.state === "output-available") {
    const output = call.output as Output;
    return output.error ? `${failed}: ${REFUSALS[output.error.code] ?? "please try again"}` : done(output);
  }
  return call.state === "output-error" || !running ? failed : `${doing}…`;
}

/** One step Genie took, which opens to show exactly what was asked and answered. */
export function ToolCard({ name, call, running }: { name: string; call: ToolUIPart | DynamicToolUIPart; running: boolean }) {
  return (
    <details className="group text-muted-foreground [details+&]:-mt-3">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg pr-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-90" />
        {labelOf(name, call, running)}
      </summary>
      <div className="mb-2 ml-5.5 space-y-2 text-sm">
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
    <p>{title}</p>
    <pre tabIndex={0} className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
);
