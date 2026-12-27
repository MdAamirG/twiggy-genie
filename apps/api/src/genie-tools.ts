// What Genie's model may do: our MCP tools, minus placing orders, plus offering a choice. The checks here are about consent. Safety
// and prices are core's, behind /mcp.
import type { createMCPClient } from "@ai-sdk/mcp";
import { type Allergen, AppError, type AskUser, askUserInput, budgetFor, type Cart, chatAllergies, CLOSEST, type Context, forgetExclusions, keepExclusions, type Language, type OfferDishes, notInCart, offerDishesInput, ordersToCancel, type Refusal, refusalOf, restaurantOf, rulesOutPaneer, saidUncheckable, type SwapDish, swapDish, swapDishInput, toAllergens, type User } from "@twiggy/core";
import { dynamicTool, type ToolSet } from "ai";
import { type ActiveOrder, askForConsent, askInstead, askToCancel, askToReplace, cantCheck, type Clash, type Consent, consentButton, dishOption, type Placed, type Previewed, type Question, whyRefused } from "./question.ts";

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
  track_order: ActiveOrder & { other_active_orders?: { order_id: string; restaurant: string }[] };
  get_menu: { dishes: { id: string; name: string; veg_type: string; spice_level: number; price: number; safe_for_you: boolean }[] };
  search_restaurants: { restaurants: { name: string; dishes: FoundDish[] }[]; excluded_summary: { count: number }; hint?: string };
};

/** Those of the server, for the one change that Genie makes in core itself (D96). */
export type ChatSettings = Pick<Context, "db" | "enforceOpenHours" | "confirmTtlSeconds" | "simSpeed">;

type Settings = {
  client: Awaited<ReturnType<typeof createMCPClient>>;
  settings: ChatSettings;
  user: User;
  language: Language;
  now: () => Date;
  message: string;
  /** Everything the user wrote in this chat, and every word the model passed as an allergy. */
  allergies: { messages: string[]; passed: string[] };
  /** What the user wrote up to their last order in this chat, and since. */
  written: { ordered: string[]; since: string[] };
  /** The last budget that the model passed to a preview since that order. */
  passedBudget: number | undefined;
  newChat: boolean;
  /** On a retry, what this turn's searches had found before it stopped. */
  searched: object[];
  /** The restaurant whose dishes may empty a cart from another one: one the user agreed to, `true` for any if they asked to change, or none. */
  mayReplaceFor: string | true | undefined;
  /** What Genie's most recent message asked. */
  last: Question | undefined;
  /** On a retry, whether this turn had changed the cart and not yet shown a preview of it. */
  unseen: boolean;
  /** On a retry, how many orders this turn had cancelled before it stopped. */
  cancelled: number;
  mayChoose: boolean;
};

/** Of several orders on their way, only the newest are listed and offered. */
const MOST_ORDERS = 5;

/** The tools that take `exclude_allergens`. */
const USE_ALLERGIES = new Set(["search_restaurants", "add_to_cart", "preview_order"]);

const failure = (code: string, message: string): Failure => ({ error: { code, message } });
export const failed = (output: object): output is Failure => "error" in output;
/** "Gulab Jamun (Large)" and "Gulab Jamun (Combo)" are one dish. */
export const withoutSize = (name: string) => name.replace(/ \(.*\)$/, "");

/**
 * The tools, and what code still has to ask once the model is done. A result is reduced to its structured content, or to our error:
 * MCP repeats the same data as text, which would double what the model reads.
 */
export async function genieTools({ client, settings, user, language, now, message, allergies: { messages, passed }, written, passedBudget, newChat, mayReplaceFor, searched, last, unseen, cancelled, mayChoose }: Settings) {
  const { db } = settings;
  const remote = await client.tools();

  /** Those in the profile are core's already. */
  const readAllergies = () => {
    const { known, unknown } = chatAllergies(messages, passed);
    return { known: known.filter((key) => !user.allergens.includes(key)), unknown };
  };
  let allergies = readAllergies();

  /** Every call that takes allergies gets all of the chat's, whoever makes it and whatever it passes (G-CARRY). */
  const withAllergies = (input: { exclude_allergens?: string[]; budget?: number }) => ({
    ...input,
    exclude_allergens: [...allergies.known, ...(input.exclude_allergens ?? []).filter((word) => toAllergens(word).length === 0 && !saidUncheckable(messages, word))],
  });

  /** Likewise the limit for the whole order, for every preview (D91). One in words, which only the model understands, is kept too (D92). */
  const withBudget = (input: { budget?: number }) => {
    passedBudget = input.budget ?? passedBudget;
    return { ...input, budget: budgetFor(written, passedBudget) };
  };

  const run = async <N extends string>(name: N, input: object): Promise<(N extends keyof Outputs ? Outputs[N] : object) | Failure> => {
    const { structuredContent, content } = (await remote[name]!.execute(name === "preview_order" ? withBudget(withAllergies(input)) : USE_ALLERGIES.has(name) ? withAllergies(input) : input, { toolCallId: name, messages: [], context: {} })) as {
      structuredContent?: object;
      content: { text: string }[];
    };
    return (structuredContent ?? JSON.parse(content[0]!.text)) as N extends keyof Outputs ? Outputs[N] : object;
  };

  /** The user's orders that are neither delivered nor cancelled, newest first, and the details of the newest few. */
  async function activeOrders() {
    const latest = await run("track_order", {});
    if (failed(latest)) return { all: [], listed: [] }; // no orders yet
    const { other_active_orders = [], order_id, restaurant, status } = latest;
    const all = [...(["DELIVERED", "CANCELLED"].includes(status) ? [] : [{ order_id, restaurant: restaurant.name }]), ...other_active_orders];
    const listed = await Promise.all(all.slice(0, MOST_ORDERS).map(({ order_id }) => run("track_order", { order_id })));
    return { all, listed: listed.filter((order): order is ActiveOrder => !failed(order)) };
  }

  /** On the cart, core counts them everywhere: in menus, for food that is already in it, and against an older preview (D89). */
  const save = () => keepExclusions({ db, user, now: now() }, allergies.known);
  if (newChat) await forgetExclusions({ db, user });
  let start = (await run("view_cart", {})) as Cart;
  if (allergies.known.some((key) => !start.exclusions.includes(key))) {
    await save();
    start = (await run("view_cart", {})) as Cart;
  }
  // Looked up once, or after one of two is cancelled, the other would be "the only one".
  const active = await activeOrders();
  const toCancel = ordersToCancel(message, active.all, {
    answers: last?.kind === "cancel" ? last.options : undefined,
    inCart: start.lines.length > 0,
    previewed: last?.kind === "consent",
  });
  let cart = start;
  /** What the user had, which only they can have emptied for another restaurant. */
  let kept = start;
  let allowed = mayReplaceFor;
  let asked: { text: string; question: Question } | undefined;
  let preview: { text: string; question: Consent } | undefined;
  let missing: string | undefined;
  const found = new Map<string, Option>();
  type Option = FoundDish & { restaurant: string };
  /** Whether a search has named the closest dish to one that can't be had. */
  let closest = false;
  const remember = ({ restaurants, hint }: Outputs["search_restaurants"]) => {
    closest ||= hint?.includes(CLOSEST) ?? false;
    for (const { name: restaurant, dishes } of restaurants) {
      for (const dish of dishes) found.set(dish.id, { ...dish, restaurant });
    }
  };
  for (const output of searched) remember(output as Outputs["search_restaurants"]);

  /** What the user asked for and can't have (D135). Until they have chosen something else, nothing they didn't ask for goes into the cart. */
  let refusal: Refusal | undefined;
  const refuse = async (query?: string) => {
    refusal ??= await refusalOf({ ...settings, user, now: now(), source: "genie" }, message, query);
    return refusal;
  };
  if (searched.some((output) => (output as Outputs["search_restaurants"]).restaurants.length === 0)) await refuse(message);
  const REFUSED = "The app tells the user why they can't have what they asked for, and offers them safe dishes to choose from. Add nothing in its place.";
  /** A dish that is in the cart already may still get another quantity. */
  const isSubstitute = async (dish_id: string) => !cart.lines.some((line) => line.dish_id === dish_id) && (await refuse())?.isSubstitute(dish_id) === true;
  const wasBlocked = (output: object) => failed(output) && ["DIET_BLOCKED", "ALLERGEN_BLOCKED"].includes(output.error.code);

  /** The model's replace_cart is ignored: it is true only when the user asked or agreed. */
  async function addToCart(input: { dish_id: string; quantity?: number; mode?: string }) {
    const removes = input.mode === "set" && input.quantity === 0;
    if (removes && !cart.lines.some(({ dish_id }) => dish_id === input.dish_id)) return notInCart(input.dish_id, cart.lines).toJSON();
    if (!removes && (await isSubstitute(input.dish_id))) return failure("ASK_FIRST", REFUSED);
    const to = removes ? undefined : await restaurantOf(db, input.dish_id);
    const replace_cart = to !== undefined && (allowed === true || allowed === to);
    if (to && cart.lines.length === 0 && kept.restaurant && (kept.restaurant.id === to || !replace_cart)) {
      // Emptying the cart ended its exclusions, but this is a swap, whichever call came first (D54).
      await keepExclusions({ db, user, now: now() }, kept.exclusions as Allergen[]);
      // A model may also empty the cart dish by dish and then go elsewhere. The cart is put back, so that the add below is refused.
      if (kept.restaurant.id !== to) for (const { dish_id, quantity } of kept.lines) await run("add_to_cart", { dish_id, quantity, mode: "set" });
    }
    const output = await run("add_to_cart", { ...input, replace_cart });
    if (failed(output)) {
      if (wasBlocked(output)) await refuse();
      if (output.error.code === "DIFFERENT_RESTAURANT") asked = askToReplace(language, output.error.details as Clash, input.quantity ?? 1, missing);
      return output;
    }
    if (replace_cart && kept.restaurant && output.restaurant?.id !== kept.restaurant.id) {
      kept = output;
      allowed = undefined; // for one change, not for every one that follows
    }
    return changed(output);
  }

  function changed(output: Cart) {
    cart = output;
    preview = undefined; // of a cart that is no longer the same
    unseen = output.lines.length > 0;
    return output;
  }

  /** In one step, so that the model can't put the new dish in and leave the old one there (D96). */
  async function swap({ old_dish_id, new_dish_id }: SwapDish) {
    const old = cart.lines.find(({ dish_id }) => dish_id === old_dish_id);
    if (await isSubstitute(new_dish_id)) return failure("ASK_FIRST", REFUSED);
    const to = await restaurantOf(db, new_dish_id);
    // Then it isn't a swap but another cart, and that is the user's to decide (G-CART).
    if (old && to && to !== cart.restaurant!.id) return addToCart({ dish_id: new_dish_id, quantity: old.quantity });
    try {
      return changed(await swapDish({ ...settings, user, now: now(), source: "genie" }, { old_dish_id, new_dish_id, exclude_allergens: allergies.known }));
    } catch (error) {
      if (error instanceof AppError) {
        if (wasBlocked(error.toJSON())) await refuse();
        return error.toJSON();
      }
      throw error;
    }
  }

  function offer({ question, dish_ids }: OfferDishes) {
    const all = dish_ids.flatMap((id) => found.get(id) ?? []);
    if (all.length < dish_ids.length) return failure("VALIDATION_ERROR", "Offer only dishes that search_restaurants returned in this turn.");
    // The same dish again, in another size or from another restaurant, is left out. Refused, the model tried the same three up to five times.
    const dishes = [...Map.groupBy(all, ({ name }) => withoutSize(name)).values()].map(([first]) => first!);
    if (dishes.length === 1) {
      const only = withoutSize(dishes[0]!.name);
      const others = [...new Set([...found.values()].map(({ name }) => withoutSize(name)))].filter((name) => name !== only);
      const next = others.length > 0 ? `Offer different dishes: the search also returned ${others.slice(0, 5).join(", ")}.` : "There is nothing to choose, so don't ask: add the best one.";
      return failure("VALIDATION_ERROR", `These are all ${only}. ${next}`);
    }
    asked = { text: question, question: { kind: "choice", options: dishes.map((dish) => dishOption(language, dish)) } };
    return { offered: dishes };
  }

  /** An order on its way is cancelled only if the user's message lets it, or else code asks (D87). Core decides whether it is too late. */
  async function cancelOrder(input: { order_id: string }) {
    if (!active.all.some(({ order_id }) => order_id === input.order_id)) {
      return failure("ORDER_NOT_FOUND", "None of the user's orders on their way has this id. It may have been delivered or cancelled already: track_order tells.");
    }
    if (toCancel.ids.length === 0 && cancelled === 0) {
      asked = askToCancel(language, active.listed, active.all.length, last?.kind === "consent");
      return failure("ASK_FIRST", "The app is asking the user which order to cancel. Wait for the answer.");
    }
    if (!toCancel.ids.includes(input.order_id) || cancelled >= toCancel.most) {
      return failure("NOT_ASKED", "The user didn't ask to cancel this order, so it stays.");
    }
    const output = await run("cancel_order", input);
    if (!failed(output)) cancelled++;
    return output;
  }

  function ask({ reason, question }: AskUser) {
    if (reason === "nothing_to_order" && mayChoose) return failure("NOTHING_MISSING", "The user leaves the choice to you. Pick the best match, and say what you assumed.");
    asked = { text: question, question: { kind: "open", options: [] } };
    return { asked: question };
  }

  /** Keeps what the model understood, also if the call is then refused. */
  async function learn(words: string[]) {
    const before = allergies;
    passed.push(...words);
    allergies = readAllergies();
    if (allergies.known.length > before.known.length) await save();
    if (allergies.known.length + allergies.unknown.length > before.known.length + before.unknown.length) preview = undefined;
  }

  /** From the cart's restaurant if there is one, and for what is left of the budget. */
  const instead = () => refusal!.instead({ restaurant: cart.restaurant?.id, most: Math.min(user.default_budget ?? Infinity, budgetFor(written, passedBudget) ?? Infinity) - cart.total });

  /** The question that must follow every preview. */
  const consentTo = ({ confirmation_id, total, expires_in_s, needs_acknowledgement }: Preview) => ({
    text: [cantCheck(language, allergies.unknown), askForConsent(language, total)].filter(Boolean).join(" "),
    question: {
      ...{ kind: "consent" as const, confirmation_id, total, needs_acknowledgement, budget: passedBudget },
      options: consentButton(language),
      expires_at: new Date(now().getTime() + expires_in_s * 1000).toISOString(),
    },
  });

  /** Whether the user must answer first. After a refusal the model goes on only if they asked for something else as well. */
  const isAsking = () => asked !== undefined || refusal?.wants_more === false;

  async function call(name: string, input: object): Promise<object> {
    // Calls made in the same step as a question would act before the user has answered it.
    if (isAsking()) return failure("WAITING_FOR_USER", "The user is being asked a question. Wait for the answer.");
    if (USE_ALLERGIES.has(name)) await learn((input as { exclude_allergens?: string[] }).exclude_allergens ?? []);
    if (name === "add_to_cart") return addToCart(input as { dish_id: string });
    if (name === "swap_dish") return swap(input as SwapDish);
    if (name === "offer_dishes") return offer(input as OfferDishes);
    if (name === "ask_user") return ask(input as AskUser);
    if (name === "cancel_order") return cancelOrder(input as { order_id: string });
    if (name === "preview_order") unseen = false;
    const { query = "" } = input as { query?: string };
    // The model tends to call paneer an allergy instead, which doesn't count, and then the search wouldn't know about it (D90).
    const output = await run(name, name === "search_restaurants" && rulesOutPaneer(message) ? { ...input, query: `${query}, no paneer` } : input);
    if (failed(output)) return output;
    if (name === "preview_order") preview = consentTo(output as Preview);
    if (name === "search_restaurants") {
      const { restaurants, excluded_summary } = output as Outputs["search_restaurants"];
      // Only in the user's own words, or a guess of the model's would be called missing.
      if (query && restaurants.length === 0 && excluded_summary.count === 0 && message.toLowerCase().includes(query.toLowerCase())) missing = query;
      remember(output as Outputs["search_restaurants"]);
      // Even if the model has left the allergy or the diet to the search, which then says only that nothing matches.
      if (restaurants.length === 0 && (await refuse(query))) return { ...output, hint: REFUSED };
    }
    return output;
  }

  const tools: ToolSet = Object.fromEntries(
    Object.entries(remote)
      // Only code may place an order (D53). The cart is among the facts and in every result of add_to_cart (D92).
      .filter(([name]) => name !== "place_order" && name !== "view_cart")
      .map(([name, { description, inputSchema }]) => [
        name,
        dynamicTool({ description, inputSchema, execute: (input) => call(name, input as object) }),
      ]),
  );
  tools.swap_dish = dynamicTool({
    description: "Puts one dish in place of another that is in the cart, in the same quantity, in one step. For \"something less spicy\" or \"a masala dosa instead\"",
    inputSchema: swapDishInput,
    execute: (input) => call("swap_dish", input as object),
  });
  tools.offer_dishes = dynamicTool({
    description: "Lets the user pick one of 2 or 3 dishes with a tap, and ends your turn. For a craving, a mood or a category instead of a dish",
    inputSchema: offerDishesInput,
    execute: (input) => call("offer_dishes", input as object),
  });
  tools.ask_user = dynamicTool({
    description: "Asks the user one short question, and ends your turn. Only for the three reasons listed. In every other case, act and say what you assumed",
    inputSchema: askUserInput,
    execute: (input) => call("ask_user", input as object),
  });

  return {
    tools,
    /** The model may call only these. Two questions in a row are one too many (D50). */
    offered: Object.keys(tools).filter((name) => (name !== "offer_dishes" || !mayChoose) && (name !== "ask_user" || (last?.kind !== "open" && last?.kind !== "cancel"))),
    cart: start,
    allergies: () => allergies,
    /** The most this order may cost without a second yes: what the user said, or their profile's budget if that is lower. */
    limit: (passed?: number) => Math.min(user.default_budget ?? Infinity, budgetFor(written, passed) ?? Infinity),
    saidLimit: budgetFor(written) !== undefined,
    active,
    toCancel: toCancel.ids,
    run,
    consentTo,
    isAsking,
    /** Whether a reply now would only name the closest dish and leave the user nothing to answer (D118). */
    isDeadEnd: () => closest && !unseen && !preview && !asked && !refusal,
    /** Whether the cart has changed and code must still show a preview of it, which saves the model a request (D92). */
    needsPreview: () => unseen,
    /** What code asks now: about the cart or a choice, or else for consent to the preview, if that is still what the cart holds. */
    question: () => {
      if (!refusal) return asked ?? preview;
      if (asked) return { ...asked, text: `${whyRefused(language, refusal)} ${asked.text}` };
      return askInstead(language, refusal, instead());
    },
    /** What the page shows as cards, if the question is code's own after a refusal. */
    instead: () => (refusal && !asked ? instead() : []),
  };
}
