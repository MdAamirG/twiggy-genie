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

/** The user's chat with its earlier messages, or a new one. Someone else's looks as if it didn't exist (G-ISO). */
export async function openChat(db: Db, user: User, now: Date, input: unknown) {
  const { chat_id, ...said } = parse(chatInput, input);
  if (chat_id === undefined) {
    const [chat] = await db.insert(conversations).values({ user_id: user.id, created_at: now }).returning();
    return { chat_id: chat!.id, ...said, history: [] };
  }
  const own = and(eq(conversations.id, chat_id), eq(conversations.user_id, user.id));
  const [chat] = z.uuid().safeParse(chat_id).success ? await db.select().from(conversations).where(own) : [];
  if (!chat) throw new AppError("CHAT_NOT_FOUND", "There is no such chat. Start a new one.");
  const history: ChatMessage[] = await db
    .select({ role: messages.role, parts: messages.parts })
    .from(messages)
    .where(eq(messages.conversation_id, chat.id))
    .orderBy(asc(messages.id));
  return { chat_id: chat.id, ...said, history };
}

export async function saveMessage(db: Db, now: Date, conversation_id: string, message: ChatMessage) {
  await db.insert(messages).values({ conversation_id, ...message, created_at: now });
}
