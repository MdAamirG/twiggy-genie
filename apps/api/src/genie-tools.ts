// What Genie's model may do: our MCP tools, minus placing orders, plus offering a choice. The checks here are about consent. Safety
// and prices are core's, behind /mcp.
import type { createMCPClient } from "@ai-sdk/mcp";
import { type Cart, type Language, type OfferDishes, offerDishesInput, restaurantOf } from "@twiggy/core";
import type { Db } from "@twiggy/db";
import { dynamicTool, type ToolSet } from "ai";
import { askForConsent, askToReplace, type Clash, type Consent, consentButton, type Placed, type Previewed, type Question, rupees } from "./question.ts";

type Preview = Previewed & {
  total: number;
  confirmation_id: string;
  expires_in_s: number;
  needs_acknowledgement: boolean;
  acknowledgement_reasons: string[];
};
type Failure = { error: { code: string; message: string; details?: unknown } };
type FoundDish = { id: string; name: string; price: number; eta_min: number };
type Outputs = {
  view_cart: Cart;
  add_to_cart: Cart;
  preview_order: Preview;
  place_order: Placed;
  search_restaurants: { restaurants: { name: string; dishes: FoundDish[] }[]; excluded_summary: { count: number } };
};

type Settings = {
  client: Awaited<ReturnType<typeof createMCPClient>>;
  db: Db;
  language: Language;
  now: () => Date;
  message: string;
  /** On a retry, what this turn's searches had found before it stopped. */
  searched: object[];
  /** The restaurant whose dishes may empty a cart from another one: one the user agreed to, `true` for any if they asked to change, or none. */
  mayReplaceFor: string | true | undefined;
};

const failure = (code: string, message: string): Failure => ({ error: { code, message } });
export const failed = (output: object): output is Failure => "error" in output;
/** "Gulab Jamun (Large)" and "Gulab Jamun (Combo)" are one dish. */
const withoutSize = (name: string) => name.replace(/ \(.*\)$/, "");

/**
 * The tools, and what code still has to ask once the model is done. A result is reduced to its structured content, or to our error:
 * MCP repeats the same data as text, which would double what the model reads.
 */
export async function genieTools({ client, db, language, now, message, mayReplaceFor, searched }: Settings) {
  const remote = await client.tools();

  const run = async <N extends string>(name: N, input: object): Promise<(N extends keyof Outputs ? Outputs[N] : object) | Failure> => {
    const { structuredContent, content } = (await remote[name]!.execute(input, { toolCallId: name, messages: [], context: {} })) as {
      structuredContent?: object;
      content: { text: string }[];
    };
    return (structuredContent ?? JSON.parse(content[0]!.text)) as N extends keyof Outputs ? Outputs[N] : object;
  };

  const start = (await run("view_cart", {})) as Cart;
  let cart = start;
  /** What the user had, which only they can have emptied for another restaurant. */
  let kept = start;
  let allowed = mayReplaceFor;
  let asked: { text: string; question: Question } | undefined;
  let preview: { text: string; question: Consent } | undefined;
  let missing: string | undefined;
  const found = new Map<string, Option>();
  type Option = FoundDish & { restaurant: string };
  const remember = ({ restaurants }: Outputs["search_restaurants"]) => {
    for (const { name: restaurant, dishes } of restaurants) {
      for (const dish of dishes) found.set(dish.id, { ...dish, restaurant });
    }
  };
  for (const output of searched) remember(output as Outputs["search_restaurants"]);

  /** The model's replace_cart is ignored: it is true only when the user asked or agreed. */
  async function addToCart(input: { dish_id: string; quantity?: number; mode?: string }) {
    const removes = input.mode === "set" && input.quantity === 0;
    const to = removes ? undefined : await restaurantOf(db, input.dish_id);
    const replace_cart = to !== undefined && (allowed === true || allowed === to);
    // A model may also empty the cart dish by dish and then go elsewhere. The cart is put back, so that the add below is refused.
    if (!replace_cart && to && cart.lines.length === 0 && kept.restaurant && kept.restaurant.id !== to) {
      for (const { dish_id, quantity } of kept.lines) await run("add_to_cart", { dish_id, quantity, exclude_allergens: kept.exclusions });
    }
    const output = await run("add_to_cart", { ...input, replace_cart });
    if (failed(output)) {
      if (output.error.code === "DIFFERENT_RESTAURANT") asked = askToReplace(language, output.error.details as Clash, input.quantity ?? 1, missing);
      return output;
    }
    if (replace_cart && kept.restaurant && output.restaurant?.id !== kept.restaurant.id) {
      kept = output;
      allowed = undefined; // for one change, not for every one that follows
    }
    cart = output;
    preview = undefined; // of a cart that is no longer the same
    return output;
  }

  function offer({ question, dish_ids }: OfferDishes) {
    const dishes = dish_ids.flatMap((id) => found.get(id) ?? []);
    if (dishes.length < dish_ids.length) return failure("VALIDATION_ERROR", "Offer only dishes that search_restaurants returned in this turn.");
    const different = new Set(dishes.map((dish) => withoutSize(dish.name)));
    if (different.size === 1) return failure("VALIDATION_ERROR", `These are all ${[...different].join()}, so there is nothing to choose. Don't ask: add the best one.`);
    if (different.size < dishes.length) return failure("VALIDATION_ERROR", "Two of these are the same dish. Leave one out, or offer another dish.");
    const options = dishes.map(({ name, price, restaurant, eta_min }) => ({
      label: name,
      detail: `${rupees(price)} · ${restaurant} · ${eta_min} min`,
      message: `${name} ${language === "English" ? "from" : "chahiye,"} ${restaurant}${language === "English" ? "" : " se"}`,
    }));
    asked = { text: question, question: { kind: "choice", options } };
    return { offered: dishes };
  }

  /** The question that must follow every preview. */
  const consentTo = ({ confirmation_id, total, expires_in_s, needs_acknowledgement }: Preview, budget?: number) => ({
    text: askForConsent(language, total),
    question: {
      ...{ kind: "consent" as const, confirmation_id, total, needs_acknowledgement, budget },
      options: consentButton(language),
      expires_at: new Date(now().getTime() + expires_in_s * 1000).toISOString(),
    },
  });

  async function call(name: string, input: object): Promise<object> {
    // Calls made in the same step as a question would act before the user has answered it.
    if (asked) return failure("WAITING_FOR_USER", "The user is being asked a question. Wait for the answer.");
    if (name === "add_to_cart") return addToCart(input as { dish_id: string });
    if (name === "offer_dishes") return offer(input as OfferDishes);
    const output = await run(name, input);
    if (failed(output)) return output;
    if (name === "preview_order") preview = consentTo(output as Preview, (input as { budget?: number }).budget);
    if (name === "search_restaurants") {
      const { restaurants, excluded_summary } = output as Outputs["search_restaurants"];
      const { query = "" } = input as { query?: string };
      // Only in the user's own words, or a guess of the model's would be called missing.
      if (query && restaurants.length === 0 && excluded_summary.count === 0 && message.toLowerCase().includes(query.toLowerCase())) missing = query;
      remember(output as Outputs["search_restaurants"]);
    }
    return output;
  }

  const tools: ToolSet = Object.fromEntries(
    Object.entries(remote)
      .filter(([name]) => name !== "place_order") // only code may place an order (D53)
      .map(([name, { description, inputSchema }]) => [
        name,
        dynamicTool({ description, inputSchema, execute: (input) => call(name, input as object) }),
      ]),
  );
  tools.offer_dishes = dynamicTool({
    description: "Lets the user pick one of 2 or 3 dishes with a tap, and ends your turn. For a craving, a mood or a category instead of a dish",
    inputSchema: offerDishesInput,
    execute: (input) => call("offer_dishes", input as object),
  });

  return {
    tools,
    cart: start,
    run,
    consentTo,
    isAsking: () => asked !== undefined,
    /** What code asks now: about the cart or a choice, or else for consent to the preview, if that is still what the cart holds. */
    question: () => asked ?? preview,
  };
}
