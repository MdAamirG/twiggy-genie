import { createHash, randomBytes } from "node:crypto";
import { and, auditLog, carts, type Db, eq, isNull, notInArray, orderItems, orderPreviews, orders, users } from "@twiggy/db";
import { z } from "zod";
import { type Cart, cartOutput, describeCart, endedWarning, exclude_allergens, keepExclusions, type Line, linesOf, prepMinutes, requireNoBlockedLines } from "./cart.ts";
import type { Context } from "./context.ts";
import { toExclusions } from "./dietary.ts";
import { eaterOf } from "./eater.ts";
import { AppError, idText, parse } from "./errors.ts";
import { travelMin } from "./eta.ts";
import { restaurantOutput } from "./restaurant.ts";
import { arrivalOf, simulationNote } from "./simulation.ts";
import type { User } from "./tokens.ts";
import { orderChanged } from "./watch.ts";

/** Above this, the user must agree to the exact total. Fixed here, so that no setting can switch the check off. */
const HIGH_TOTAL = 2000;

export const previewOrderInput = z.object({
  budget: z
    .number()
    .optional()
    .describe("The most the user wants to spend on this order, in rupees. Can only lower the limit in their profile"),
  exclude_allergens,
});

export const orderOutput = cartOutput.omit({ exclusions: true }).extend({
  restaurant: restaurantOutput,
  eta_min: z.number().describe("Minutes until delivery"),
  address: z.string().describe("Where it is delivered. Comes from the user's profile and can't be changed here"),
});

export const previewOrderOutput = orderOutput.extend({
  confirmation_id: z.string().describe("Pass it to place_order once the user agrees"),
  expires_in_s: z.number(),
  exclusions: cartOutput.shape.exclusions,
  needs_acknowledgement: z.boolean().describe("Whether the user must agree to the exact total"),
  acknowledgement_reasons: z.array(z.string()),
});

export const placeOrderInput = z.object({
  confirmation_id: idText().describe("From preview_order"),
  acknowledge_total: z
    .number()
    .optional()
    .describe("The exact total in rupees, once the user has agreed to it. Needed when needs_acknowledgement was true"),
});

export const simulation_note = z.string().optional().describe("Present when orders move faster than real time. Tell the user");

export const expected_delivery_at = z
  .string()
  .describe("When it really arrives, ISO 8601, India time. Tell the user this time, not one worked out from the minutes");

export const placeOrderOutput = orderOutput.extend({
  order_id: z.string(),
  status: z.literal("PLACED"),
  placed_at: z.string().describe("ISO 8601, UTC"),
  expected_delivery_at,
  simulation_note,
});

const newId = (prefix: string) => `${prefix}_${randomBytes(16).toString("base64url")}`;

/** What is ordered from: the user's own cart, or a group's (D121). Both go through the same checks below. */
export type Basket = {
  group_id?: string;
  /** Makes other calls that change it wait until the transaction ends. */
  open: (tx: Db, user: User) => Promise<{
    /** `agreed` changes whenever the user would be agreeing to something else (D22). */
    load: (ctx: Context) => Promise<{ lines: Line[]; cart: Cart; agreed: unknown }>;
    /** Once it is ordered. */
    clear: () => Promise<unknown>;
  }>;
};

const ownCart: Basket = {
  open: async (tx, user) => {
    const [cartRow] = await tx.select().from(carts).where(eq(carts.user_id, user.id)).for("update");
    return {
      load: async (ctx) => {
        // Without a cart row nothing is locked, so whatever another call adds meanwhile must not be ordered.
        const lines = cartRow ? await linesOf(tx, ctx.user) : [];
        const eater = await eaterOf(tx, ctx.user);
        const cart = describeCart(ctx, lines, eater);
        requireNoBlockedLines(cart);
        return { lines, cart, agreed: [lines.map(({ dish, quantity }) => [dish.id, quantity, dish.price]), eater.exclusions] };
      },
      clear: async () => cartRow && tx.delete(carts).where(eq(carts.id, cartRow.id)), // takes its lines and exclusions with it
    };
  },
};

const hashOf = (agreed: unknown, { address_text, lat, lng }: User) =>
  createHash("sha256").update(JSON.stringify([agreed, address_text, lat, lng])).digest("hex");

/** A confirmation is for one basket only. */
const forBasket = ({ group_id }: Basket) => (group_id === undefined ? isNull(orderPreviews.group_id) : eq(orderPreviews.group_id, group_id));

export async function previewOrder(ctx: Context, input: unknown): Promise<z.output<typeof previewOrderOutput>> {
  const { budget, ...args } = parse(previewOrderInput, input);
  const said = toExclusions(args.exclude_allergens);
  if (said.length > 0) await keepExclusions(ctx, said);
  return preview(ctx, budget, ownCart);
}

export function preview(ctx: Context, budget: number | undefined, basket: Basket): Promise<z.output<typeof previewOrderOutput>> {
  const { db, user, now, confirmTtlSeconds } = ctx;
  return logRefusal(ctx, "preview_order", () =>
    db.transaction(async (tx) => {
      // Waits for an order being placed, or this preview of the same cart would escape being voided by it.
      const { load } = await basket.open(tx, user);
      const { lines, cart, agreed } = await load(ctx);
      if (lines.length === 0) throw new AppError("CART_EMPTY", "The cart is empty. Add a dish first.");
      const address = addressOf(user);

      const confirmation_id = newId("cf");
      const ack_reasons = acknowledgementReasons(cart.total, Math.min(user.default_budget ?? Infinity, budget ?? Infinity));
      await tx.insert(orderPreviews).values({
        confirmation_id,
        user_id: user.id,
        group_id: basket.group_id,
        cart_hash: hashOf(agreed, user),
        ack_reasons,
        expires_at: new Date(now.getTime() + confirmTtlSeconds * 1000),
      });
      return previewOrderOutput.parse({
        ...cart,
        confirmation_id,
        expires_in_s: confirmTtlSeconds,
        address,
        needs_acknowledgement: ack_reasons.length > 0,
        acknowledgement_reasons: ack_reasons,
      });
    }),
  );
}

/** Places the previewed order, once. A refusal changes nothing, so the confirmation can be used again (D22). */
export const placeOrder = (ctx: Context, input: unknown) => place(ctx, input, ownCart);

export async function place(ctx: Context, input: unknown, basket: Basket): Promise<z.output<typeof placeOrderOutput>> {
  const { db, now } = ctx;
  const { confirmation_id, acknowledge_total } = parse(placeOrderInput, input);
  const placed = await logRefusal(ctx, "place_order", () =>
    db.transaction(async (tx) => {
      // Calls at once wait here for each other and for add_to_cart. Everything is read after this, so that a call that
      // waited sees the order the first one placed.
      const { load, clear } = await basket.open(tx, ctx.user);
      // The profile too: an allergy or address may have been saved while this call waited, and
      // none can be until the order is placed.
      const [saved] = await tx.select().from(users).where(eq(users.id, ctx.user.id)).for("share");
      const user = saved!;

      const [preview] = await tx
        .select()
        .from(orderPreviews)
        .where(and(eq(orderPreviews.confirmation_id, confirmation_id), eq(orderPreviews.user_id, user.id), forBasket(basket)));
      if (!preview) {
        throw new AppError("CONFIRMATION_INVALID", "There is no such confirmation, or an order placed since has voided it. Preview the order and ask the user again.");
      }
      const [existing] = await tx.select().from(orders).where(eq(orders.confirmation_id, confirmation_id));
      if (existing) {
        throw new AppError("CONFIRMATION_USED", `This confirmation already placed order ${existing.id}. Nothing was ordered again.`, {
          order_id: existing.id,
        });
      }
      if (now >= preview.expires_at) {
        throw new AppError("CONFIRMATION_EXPIRED", "The confirmation has expired. Preview the order and ask the user again.");
      }

      const { lines, cart, agreed } = await load({ ...ctx, user }); // first, because it names a blocked dish
      if (hashOf(agreed, user) !== preview.cart_hash) {
        throw new AppError(
          "CART_CHANGED",
          "The cart, a price, an allergy or the delivery address changed after the preview. Preview the order and ask the user again.",
        );
      }
      if (preview.ack_reasons.length > 0 && acknowledge_total !== cart.total) {
        throw new AppError(
          "ACKNOWLEDGEMENT_REQUIRED",
          `${preview.ack_reasons.join(" ")} Ask the user to agree to the exact total, ${rupees(cart.total)}. Once they do, call ` +
            "again with the same confirmation_id and that total in acknowledge_total.",
          { total: cart.total, reasons: preview.ack_reasons },
        );
      }

      const { restaurant } = lines[0]!;
      const order = {
        id: newId("ord"),
        user_id: user.id,
        confirmation_id,
        group_id: basket.group_id,
        restaurant_id: restaurant.id,
        total: cart.total,
        address_text: addressOf(user),
        ...{ lat: user.lat, lng: user.lng },
        prep_minutes: prepMinutes(lines),
        travel_minutes: travelMin(restaurant, user),
        placed_at: now,
      };
      await tx.insert(orders).values(order);
      await tx
        .insert(orderItems)
        .values(cart.lines.map(({ dish_id, name, quantity, price }) => ({ order_id: order.id, dish_id, name, quantity, price })));
      // An older preview must not come back to life if the user adds the same dishes again. Used ones stay, so that they
      // can still name their order.
      const used = tx.select({ id: orders.confirmation_id }).from(orders).where(eq(orders.user_id, user.id));
      await tx
        .delete(orderPreviews)
        .where(and(eq(orderPreviews.user_id, user.id), forBasket(basket), notInArray(orderPreviews.confirmation_id, used)));
      await clear();
      return placeOrderOutput.parse({
        ...cart,
        order_id: order.id,
        status: "PLACED",
        placed_at: now.toISOString(),
        expected_delivery_at: arrivalOf(order, ctx.simSpeed),
        ...simulationNote(order, ctx.simSpeed),
        address: order.address_text,
        warnings: [...cart.warnings, ...endedWarning(cart.exclusions)],
      });
    }),
  );
  orderChanged(ctx.user.id);
  return placed;
}

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

const acknowledgementReasons = (total: number, budget: number) => [
  ...(total > HIGH_TOTAL ? [`The total is above ${rupees(HIGH_TOTAL)}.`] : []),
  ...(total > budget ? [`The total is above the user's budget of ${rupees(budget)}.`] : []),
];

function addressOf(user: User) {
  const address = user.address_text?.trim();
  if (address) return address;
  throw new AppError("ADDRESS_REQUIRED", "The user has no delivery address. They must add one to their Twiggy profile first.");
}

/** Writes a refusal to the audit log. It does so after `run` has ended, so that a rollback can't erase the entry. */
export async function logRefusal<T>({ db, user, now, source }: Context, action: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) {
      await db.insert(auditLog).values({
        user_id: user.id,
        source,
        action,
        decision: "blocked",
        reason: `${error.code}: ${error.message}`,
        created_at: now,
      });
    }
    throw error;
  }
}
