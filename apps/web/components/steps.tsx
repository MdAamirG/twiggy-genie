import { cn } from "cn";
import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { ArrowLeftRight, BookOpen, ChefHat, ChevronRight, CircleHelp, ListChecks, type LucideIcon, MapPinned, ReceiptText, Search, ShoppingBag, Undo2 } from "lucide-react";
import { rupees } from "@/lib/cart";

type Priced = { lines?: { name: string; quantity: number }[]; total?: number };
/** The parts of our tools' results that a label uses. */
type Output = Priced & {
  error?: { code: string };
  restaurants?: unknown[];
  restaurant?: { name: string };
  status?: string;
};
export type Call = ToolUIPart | DynamicToolUIPart;

const dishes = ({ lines = [], total }: Priced) =>
  lines.length > 0 ? `${lines.map((line) => `${line.quantity} × ${line.name}`).join(", ")}, ${rupees(total ?? 0)}` : "empty";
const statusOf = ({ status = "" }: Output) => status.toLowerCase().replaceAll("_", " ");

/** What each tool is doing, what came of it, and what it couldn't do. */
const LABELS: Record<string, [icon: LucideIcon, doing: string, done: (output: Output) => string, failed: string]> = {
  search_restaurants: [Search, "Searching restaurants", ({ restaurants = [] }) => `Searched: ${restaurants.length} ${restaurants.length === 1 ? "restaurant" : "restaurants"} found`, "Couldn't search"],
  get_menu: [BookOpen, "Checking the menu", ({ restaurant }) => `Read the menu of ${restaurant?.name}`, "Couldn't read the menu"],
  add_to_cart: [ShoppingBag, "Updating the cart", (cart) => `Updated the cart: ${dishes(cart)}`, "Couldn't update the cart"],
  swap_dish: [ArrowLeftRight, "Swapping a dish", (cart) => `Swapped a dish: ${dishes(cart)}`, "Couldn't swap the dish"],
  view_cart: [ShoppingBag, "Checking the cart", (cart) => `Checked the cart: ${dishes(cart)}`, "Couldn't check the cart"],
  preview_order: [ReceiptText, "Preparing a preview", (preview) => `Prepared a preview: ${dishes(preview)}`, "Couldn't prepare a preview"],
  offer_dishes: [ListChecks, "Choosing dishes to offer", () => "Offered a choice", "Couldn't offer dishes"],
  ask_user: [CircleHelp, "Asking you", () => "Asked you a question", "Couldn't ask you"],
  place_order: [ChefHat, "Placing the order", (order) => `Ordered: ${dishes(order)}`, "Didn't place the order"],
  track_order: [MapPinned, "Finding the order", (order) => `Found the order: ${statusOf(order)}`, "Couldn't find the order"],
  cancel_order: [Undo2, "Cancelling the order", (order) => `Order ${statusOf(order)}`, "Couldn't cancel the order"],
};
const OTHER: (typeof LABELS)[string] = [ListChecks, "Working", () => "Done", "Something went wrong"];

/** "Searching restaurants…" */
export const doing = (name: string) => `${(LABELS[name] ?? OTHER)[1]}…`;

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

/** What a step is doing or has come to, and whether it went wrong. */
function stateOf(name: string, call: Call, running: boolean) {
  const [icon, doing, done, failed] = LABELS[name] ?? OTHER;
  if (call.state === "output-available") {
    const output = call.output as Output;
    return output.error ? { icon, label: `${failed}: ${REFUSALS[output.error.code] ?? "please try again"}`, refused: true } : { icon, label: done(output) };
  }
  return call.state === "output-error" || !running ? { icon, label: failed, refused: true } : { icon, label: `${doing}…`, open: true };
}

/** What Genie did for one reply, step by step. Folded, it shows the latest step. Each step opens to show exactly what was asked and answered. */
export function Steps({ calls, running }: { calls: { name: string; call: Call }[]; running: boolean }) {
  const steps = calls.map(({ name, call }) => ({ name, call, ...stateOf(name, call, running) }));
  const last = steps.at(-1)!;
  return (
    <details className="group/steps max-w-xl text-muted-foreground">
      <summary className="type-small flex min-h-11 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-sm pr-2 font-medium transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/steps:rotate-90" />
        <span className={cn(last.open && "shimmer-text")}>{last.open ? last.label : steps.length === 1 ? last.label : `${steps.length} steps · ${last.label}`}</span>
      </summary>
      <ol className="mt-1 mb-2 animate-rise">
        {steps.map(({ name, call, icon: Icon, label, refused, open }, index) => (
          <li key={call.toolCallId} className="relative flex gap-3 pb-2">
            {index < steps.length - 1 && <span aria-hidden="true" className="absolute top-8 bottom-0 left-4 w-px bg-border" />}
            <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full", refused ? "bg-warn-soft text-warn" : "bg-secondary text-secondary-foreground")}>
              <Icon className="size-4" />
            </span>
            <details className="group/step min-w-0 flex-1">
              <summary className="type-small flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-sm hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span className={cn("min-w-0", open && "shimmer-text")}>{label}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/step:rotate-90" />
              </summary>
              <div className="type-small space-y-2 py-2">
                <p>
                  Tool: <code>{name}</code>
                </p>
                <Json title="Asked" value={call.input} />
                {call.state === "output-available" && <Json title="Answered" value={call.output} />}
              </div>
            </details>
          </li>
        ))}
      </ol>
    </details>
  );
}

const Json = ({ title, value }: { title: string; value: unknown }) => (
  <div>
    <p>{title}</p>
    <pre tabIndex={0} className="type-caption max-h-64 overflow-auto rounded-sm bg-muted p-3 text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
);
