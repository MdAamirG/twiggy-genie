import { and, asc, type Db, desc, eq, orderItems, orders, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { AppError, parse } from "./errors.ts";
import { logRefusal, orderOutput } from "./order.ts";
import { publicRestaurant } from "./restaurant.ts";

const STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;

export const trackOrderInput = z.object({
  order_id: z.string().optional().describe("From place_order. Leave it out for the user's latest order"),
});

export const cancelOrderInput = z.object({
  order_id: z.string().describe("From place_order or track_order"),
});

export const trackOrderOutput = orderOutput.omit({ eta_min: true, warnings: true }).extend({
  order_id: z.string(),
  status: z.enum(STATUSES),
  placed_at: z.string().describe("ISO 8601, UTC"),
  eta_minutes_remaining: z.number().optional().describe("Real minutes until delivery. Missing when the order is cancelled"),
  timeline: z.array(
    z.object({
      status: z.enum(STATUSES),
      at: z.string().describe("ISO 8601, UTC. An estimate until the stage is reached"),
      reached: z.boolean(),
    }),
  ),
});

type Order = typeof orders.$inferSelect;
type Clock = Pick<Context, "now" | "simSpeed">;

export async function trackOrder(ctx: Context, input: unknown): Promise<z.output<typeof trackOrderOutput>> {
  const { order_id } = parse(trackOrderInput, input);
  const [order] = await ctx.db
    .select()
    .from(orders)
    .where(and(eq(orders.user_id, ctx.user.id), order_id === undefined ? undefined : eq(orders.id, order_id)))
    .orderBy(desc(orders.placed_at))
    .limit(1);
  if (!order) throw order_id === undefined ? new AppError("ORDER_NOT_FOUND", "The user has no orders yet.") : notFound(order_id);
  return describeOrder(ctx.db, order, ctx);
}

/** Needs no confirmation (D31). Cancelling again returns the same cancelled order. */
export async function cancelOrder(ctx: Context, input: unknown): Promise<z.output<typeof trackOrderOutput>> {
  const { order_id } = parse(cancelOrderInput, input);
  return logRefusal(ctx, "cancel_order", () =>
    ctx.db.transaction(async (tx) => {
      // Locked, so that two calls at once can't both set the time it was cancelled.
      const [order] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.user_id, ctx.user.id), eq(orders.id, order_id)))
        .for("update");
      if (!order) throw notFound(order_id);
      if (order.cancelled_at) return describeOrder(tx, order, ctx);

      const status = statusOf(timelineOf(order, ctx));
      if (status === "OUT_FOR_DELIVERY" || status === "DELIVERED") {
        const reason = status === "DELIVERED" ? "has been delivered" : "is out for delivery";
        throw new AppError("CANNOT_CANCEL", `The order ${reason}, so it can't be cancelled any more.`, { status });
      }
      await tx.update(orders).set({ cancelled_at: ctx.now }).where(eq(orders.id, order.id));
      return describeOrder(tx, { ...order, cancelled_at: ctx.now }, ctx);
    }),
  );
}

const notFound = (orderId: string) => new AppError("ORDER_NOT_FOUND", `There is no order with id ${orderId}.`);

/** Every stage and its real time. Worked out from the order each time, so that a restart can't stall it (D11). */
function timelineOf(order: Order, { now, simSpeed }: Clock) {
  const { placed_at, prep_minutes, travel_minutes, cancelled_at } = order;
  const until = cancelled_at ?? now;
  const stage = (status: (typeof STATUSES)[number], simulatedMinutes: number) => {
    const at = new Date(placed_at.getTime() + (simulatedMinutes * 60_000) / simSpeed);
    return { status, at, reached: at <= until };
  };
  const stages = [
    { status: "PLACED" as const, at: placed_at, reached: true }, // even if this server's clock is slightly behind
    stage("ACCEPTED", 1),
    stage("PREPARING", 2),
    stage("OUT_FOR_DELIVERY", 2 + prep_minutes),
    stage("DELIVERED", 2 + prep_minutes + travel_minutes),
  ];
  if (!cancelled_at) return stages;
  return [...stages.filter((s) => s.reached), { status: "CANCELLED" as const, at: cancelled_at, reached: true }];
}

const statusOf = (timeline: ReturnType<typeof timelineOf>) => timeline.findLast((stage) => stage.reached)!.status;

async function describeOrder(db: Db, order: Order, clock: Clock): Promise<z.output<typeof trackOrderOutput>> {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, order.restaurant_id));
  const items = await db.select().from(orderItems).where(eq(orderItems.order_id, order.id)).orderBy(asc(orderItems.dish_id));
  const timeline = timelineOf(order, clock);
  const minutesLeft = Math.ceil((timeline.at(-1)!.at.getTime() - clock.now.getTime()) / 60_000);
  return trackOrderOutput.parse({
    order_id: order.id,
    status: statusOf(timeline),
    placed_at: order.placed_at.toISOString(),
    restaurant: publicRestaurant(restaurant!),
    lines: items.map((item) => ({ ...item, line_total: item.price * item.quantity })),
    total: order.total,
    address: order.address_text,
    ...(!order.cancelled_at && { eta_minutes_remaining: Math.max(0, minutesLeft) }),
    timeline: timeline.map((stage) => ({ ...stage, at: stage.at.toISOString() })),
  });
}
