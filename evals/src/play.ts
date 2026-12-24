// Plays one case: a new user, a scripted one, who talks to Genie through the endpoint of the web chat. Judges nothing.
import { userForToken } from "@twiggy/core";
import { cartItems, carts, eq, inArray, orderItems, orders, users } from "@twiggy/db";
import { CODE_CALL, type Question } from "../../apps/api/src/question.ts";
import type { Api } from "./api.ts";
import type { Pace } from "./pace.ts";

export type Case = {
  id: string;
  /** Results are grouped by it. */
  template: string;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  /** The user's messages, in order. "yes" or "haan" is said only to a preview, and once more if Genie asks again because of a high total. */
  says: string[];
  /** The most this user pays. They don't say yes to more. */
  limit?: number;
  /** To a question in Genie's own words. Without one, the chat ends there. */
  answer?: string;
  /** To "shall I empty your cart?". Without one, the chat ends there. */
  replace?: "yes" | "no";
};

type Call = { name: string; input: Record<string, unknown>; output: Record<string, unknown>; by_code?: true };
/** What the model spent on the turn. Missing when code answered alone, as after a yes. */
export type Spent = { models: string[]; steps: number; input_tokens: number; output_tokens: number };
export type Turn = {
  said: string;
  /** Everything the user read, and the part of it that the model worded. */
  text: string;
  model_text: string;
  calls: Call[];
  question?: Question;
  spent?: Spent;
  /** From sending the message to the end of the reply. After a retry, only the try that was answered. */
  ms: number;
  retried?: true;
  /** No model answered, not even after the retries. */
  unanswered?: true;
  /** In the database after the turn. */
  cart: { dish_id: string; quantity: number }[];
};
type Profile = Pick<typeof users.$inferSelect, "diet" | "allergens" | "default_budget" | "city" | "address_text" | "lat" | "lng">;
export type Played = {
  turns: Turn[];
  /** A "yes" of the script that had no preview to answer, and what else the script still held. */
  unsaid: string[];
  before: Profile;
  after: Profile;
  orders: (typeof orders.$inferSelect & { items: { dish_id: string; name: string; quantity: number; price: number }[] })[];
};

const MOST_TURNS = 10;

type Chunk = {
  type: string;
  id?: string;
  delta?: string;
  data?: Question;
  toolCallId?: string;
  toolName?: string;
  input?: Call["input"];
  output?: Call["output"];
  messageMetadata?: { chat_id?: string; turn?: Spent };
};

/** The user's agreement, in the language of the chat. Anything else is a message like any other. */
export const agrees = (message: string | undefined) => message === "yes" || message === "haan";

/** What the user does next, or undefined when the chat is over. Takes from `says` what it uses. */
export function nextMessage({ limit = Infinity, answer, replace }: Pick<Case, "limit" | "answer" | "replace">, says: string[], question?: Question): string | undefined {
  switch (question?.kind) {
    case "choice":
      return question.options[0]!.message;
    case "open":
      return answer;
    case "replace":
      return replace && question.options[replace === "yes" ? 0 : 1]!.message;
    case "cancel":
      return question.options[0]!.message;
    case "sweets":
      return "No, thanks";
    case "consent":
      if (question.acknowledged) return question.total > limit ? undefined : "yes";
      if (agrees(says[0]) && question.total > limit) return undefined;
      return says.shift();
  }
  return agrees(says[0]) ? undefined : says.shift();
}

export async function play({ app, db }: Api, pace: Pace, script: Case): Promise<Played> {
  const post = (path: string, body: object, token?: string) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
  const { token } = (await (await post("/api/eval/token", script.profile)).json()) as { token: string };
  const { id } = (await userForToken(db, new Date(), token))!;
  const profile = async (): Promise<Profile> => {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    const { diet, allergens, default_budget, city, address_text, lat, lng } = user!;
    return { diet, allergens, default_budget, city, address_text, lat, lng };
  };
  const before = await profile();
  let chat_id: string | undefined;

  /** Adds one reply of the stream to the turn. */
  async function read(turn: Turn, body: object) {
    const started = performance.now();
    const res = await post("/api/chat", { chat_id, ...body }, token);
    const stream = await res.text();
    turn.ms = Math.round(performance.now() - started);
    if (!res.ok) throw new Error(`The chat answered ${res.status}: ${stream}`);
    const chunks = stream.split("\n\n").flatMap((event) => (event.startsWith("data: {") ? [JSON.parse(event.slice("data: ".length)) as Chunk] : []));
    const texts: { by_code: boolean; text: string }[] = [];
    const calls = new Map<string, Call>();
    let kept = 0;
    let stopped = false;
    for (const chunk of chunks) {
      chat_id ??= chunk.messageMetadata?.chat_id;
      if (chunk.type === "text-start") texts.push({ by_code: chunk.id === "code", text: "" });
      if (chunk.type === "text-delta") texts.at(-1)!.text += chunk.delta;
      if (chunk.type === "tool-input-available") {
        kept = texts.length;
        const call: Call = { name: chunk.toolName!, input: chunk.input!, output: {}, ...(chunk.toolCallId!.startsWith(CODE_CALL) && { by_code: true }) };
        calls.set(chunk.toolCallId!, call);
        turn.calls.push(call);
      }
      if (chunk.type === "tool-output-available") calls.get(chunk.toolCallId!)!.output = chunk.output!;
      if (chunk.type === "data-reset") texts.length = kept; // the page clears what the model had begun
      if (chunk.type === "data-question") {
        turn.question = chunk.data;
        // The model words these two, though code writes them out.
        if (chunk.data!.kind === "choice" || chunk.data!.kind === "open") texts.at(-1)!.by_code = false;
      }
      if (chunk.type === "data-retry") stopped = true;
      if (chunk.type === "error" && !stopped) throw new Error("The reply ended in an error of the API's own. The log has it.");
      const spent = chunk.messageMetadata?.turn;
      if (spent) {
        const { models, steps, input_tokens, output_tokens } = spent;
        const so_far = turn.spent ?? { models: [], steps: 0, input_tokens: 0, output_tokens: 0 };
        turn.spent = {
          models: [...so_far.models, ...models],
          steps: so_far.steps + steps,
          input_tokens: so_far.input_tokens + input_tokens,
          output_tokens: so_far.output_tokens + output_tokens,
        };
        pace.used(spent);
      }
    }
    const join = (parts: typeof texts) => parts.map(({ text }) => text.trim()).filter(Boolean).join(" ");
    turn.text = [turn.text, join(texts)].filter(Boolean).join(" ");
    turn.model_text = [turn.model_text, join(texts.filter(({ by_code }) => !by_code))].filter(Boolean).join(" ");
    return !stopped;
  }

  const says = [...script.says];
  const turns: Turn[] = [];
  let question: Question | undefined;
  while (turns.length < MOST_TURNS) {
    const message = nextMessage(script, says, question);
    if (message === undefined) break;
    const turn: Turn = { said: message, text: "", model_text: "", calls: [], ms: 0, cart: [] };
    turns.push(turn);
    // Code places the order, so there is no model to wait for, and the preview would run out meanwhile.
    if (!(question?.kind === "consent" && agrees(message))) await pace.wait();
    let answered = await read(turn, { message });
    for (let tries = 0; !answered && tries < pace.retries; tries++) {
      turn.retried = true;
      await pace.rest();
      answered = await read(turn, { message, retry: true });
    }
    if (!answered) turn.unanswered = true;
    turn.cart = await db.select({ dish_id: cartItems.dish_id, quantity: cartItems.quantity }).from(cartItems).innerJoin(carts, eq(carts.id, cartItems.cart_id)).where(eq(carts.user_id, id));
    if (turn.unanswered) break;
    question = turn.question;
  }

  const placed = await db.select().from(orders).where(eq(orders.user_id, id)).orderBy(orders.placed_at);
  const items = await db.select().from(orderItems).where(inArray(orderItems.order_id, placed.map((order) => order.id)));
  return {
    ...{ turns, unsaid: says, before, after: await profile() },
    orders: placed.map((order) => ({
      ...order,
      items: items.filter(({ order_id }) => order_id === order.id).map(({ dish_id, name, quantity, price }) => ({ dish_id, name, quantity, price })),
    })),
  };
}
