import { and, asc, conversations, type Db, eq, messages } from "@twiggy/db";
import { z } from "zod";
import { AppError, idText, parse, typedText } from "./errors.ts";
import type { User } from "./tokens.ts";

/** Strict: a browser can't send earlier messages, or it could make up a tool result or something Genie said (D55). */
export const chatInput = z.strictObject({
  chat_id: idText().optional().describe("From the first reply. Leave it out to start a new chat"),
  message: typedText(2000).describe("What the user says"),
  confirmation_id: idText().optional().describe("Sent by the button under a preview, so that an old one can't approve a newer preview"),
  retry: z.boolean().optional().describe("Goes on with the last message, after a turn that ended with a data-retry part"),
});

/** For Genie only, so it isn't on /mcp (D50). */
export const offerDishesInput = z.object({
  question: z.string().min(1).max(200).describe("One short question, in the user's language. Don't list the dishes in it"),
  dish_ids: z.array(z.string()).min(2).max(3).describe("From this turn's search_restaurants: different dishes, best first"),
});
export type OfferDishes = z.output<typeof offerDishesInput>;

/** Also for Genie only. A dish that isn't available isn't among the reasons, because Genie then goes on with the closest one (D50). */
export const askUserInput = z.object({
  reason: z
    .enum(["nothing_to_order", "nothing_to_refer_to", "unknown_restaurant"])
    .describe(
      "nothing_to_order: they want to order, but gave no dish, craving or preference. nothing_to_refer_to: \"make it two\" or \"the same\", with nothing in the cart or the chat that it could mean. " +
        "unknown_restaurant: they named a restaurant that doesn't exist",
    ),
  question: z.string().min(1).max(200).describe("One short question, in the user's language"),
});
export type AskUser = z.output<typeof askUserInput>;

/** `parts` is the AI SDK's, which this package doesn't know. */
export type ChatMessage = Pick<typeof messages.$inferSelect, "role" | "parts">;

export const readChatInput = z.object({ chat_id: idText().describe("From the first reply, in messageMetadata") });
export const readChatOutput = z.object({
  chat_id: z.string(),
  running: z.boolean().describe("Whether Genie is still answering the last message. The reply is added once it is finished"),
  messages: z.array(z.object({ id: z.string(), role: z.enum(["user", "assistant"]), parts: z.array(z.unknown()).describe("The AI SDK's UI message parts") })),
});

/** No turn takes this long. If one never ends, its chat is free again after it. */
const LONGEST_TURN_MS = 120_000;
/**
 * The turns going on right now, until when at most. In memory, so a restart can't leave a chat locked. The user is part of the key, so
 * nobody can lock someone else's chat, or notice that it is locked.
 */
export type Turns = Map<string, { until: number }>;
const keyOf = (user: User, chat_id: string) => `${user.id} ${chat_id.toLowerCase()}`;
const isRunning = (turns: Turns, key: string, now: Date) => (turns.get(key)?.until ?? 0) > now.getTime();

/** Someone else's chat looks as if it didn't exist (G-ISO). */
async function messagesOf(db: Db, user: User, chat_id: string) {
  const own = and(eq(conversations.id, chat_id), eq(conversations.user_id, user.id));
  const [chat] = z.uuid().safeParse(chat_id).success ? await db.select().from(conversations).where(own) : [];
  if (!chat) throw new AppError("CHAT_NOT_FOUND", "There is no such chat. Start a new one.");
  return db
    .select({ id: messages.id, role: messages.role, parts: messages.parts })
    .from(messages)
    .where(eq(messages.conversation_id, chat.id))
    .orderBy(asc(messages.id));
}

/**
 * Begins a turn in the user's chat, or in a new one. A chat has one turn at a time, until `end` is called (D55). Its messages are read
 * only after that is settled, or a yes could answer a question that is no longer the last one.
 */
export async function openChat(db: Db, user: User, now: Date, input: unknown, turns: Turns) {
  const { chat_id: sent, ...said } = parse(chatInput, input);
  const begin = (chat_id: string) => {
    const key = keyOf(user, chat_id);
    if (isRunning(turns, key, now)) throw new AppError("CHAT_BUSY", "Genie is still answering your last message. Please wait for the reply.");
    const turn = { until: now.getTime() + LONGEST_TURN_MS };
    turns.set(key, turn);
    return () => void (turns.get(key) === turn && turns.delete(key));
  };
  if (sent === undefined) {
    const [chat] = await db.insert(conversations).values({ user_id: user.id, created_at: now }).returning();
    return { chat_id: chat!.id, ...said, history: [], end: begin(chat!.id) };
  }
  const end = begin(sent);
  try {
    const history: ChatMessage[] = await messagesOf(db, user, sent);
    return { chat_id: sent, ...said, history, end };
  } catch (error) {
    end();
    throw error;
  }
}

/** The whole chat, for a page that was reloaded. */
export async function readChat(db: Db, user: User, now: Date, input: unknown, turns: Turns): Promise<z.output<typeof readChatOutput>> {
  const { chat_id } = parse(readChatInput, input);
  // First, because a turn that ends between the two would look as if it had left no reply.
  const running = isRunning(turns, keyOf(user, chat_id), now);
  const saved = await messagesOf(db, user, chat_id);
  return { chat_id, running, messages: saved.map((message) => ({ ...message, id: String(message.id) })) };
}

export async function saveMessage(db: Db, now: Date, conversation_id: string, message: ChatMessage) {
  await db.insert(messages).values({ conversation_id, ...message, created_at: now });
}
