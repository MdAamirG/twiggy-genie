import { and, asc, type Db, desc, eq, orderItems, orders, restaurants } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { AppError, idText, parse } from "./errors.ts";
import { logRefusal, orderOutput } from "./order.ts";
import { publicRestaurant } from "./restaurant.ts";

const STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;

export const trackOrderInput = z.object({
  order_id: idText().optional().describe("From place_order. Leave it out for the user's latest order"),
});

export const cancelOrderInput = z.object({
  order_id: idText().describe("From place_order or track_order"),
});

export const trackOrderOutput = orderOutput.omit({ eta_min: true, warnings: true }).extend({
  order_id: z.string(),
  status: z.enum(STATUSES),
  placed_at: z.string().describe("ISO 8601, UTC"),
  eta_minutes_remaining: z.number().optional().describe("Minutes until delivery, counting down from the preview's eta_min. Missing when the order is cancelled"),
  timeline: z.array(
    z.object({
      status: z.enum(STATUSES),
      minute: z.number().describe("Minutes after placing, on the same scale as eta_minutes_remaining"),
      reached: z.boolean(),
      at: z.string().optional().describe("When it really happened, ISO 8601, UTC. Missing until it is reached"),
    }),
  ),
  simulation_note: z.string().optional().describe("Present when orders move faster than real time. Tell the user"),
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
  if (!order) throw order_id === undefined ? new AppError("ORDER_NOT_FOUND", "The user has no orders yet.") : notFound();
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
      if (!order) throw notFound();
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

/** Leaves out the id: the message goes to the audit log, and the id can be any text of any size. */
const notFound = () => new AppError("ORDER_NOT_FOUND", "There is no order with that id.");

/**
 * Every stage, in the same delivery minutes as the ETA. `simSpeed` of them pass in a real one. Worked out from the order
 * each time, so that a restart can't stall it (D11).
 */
function timelineOf(order: Order, { now, simSpeed }: Clock) {
  const { placed_at, prep_minutes, travel_minutes, cancelled_at } = order;
  const passed = minutesPassed(order, cancelled_at ?? now, simSpeed);
  const stage = (status: (typeof STATUSES)[number], minute: number) => ({
    status,
    minute,
    reached: minute <= passed,
    at: new Date(placed_at.getTime() + (minute * 60_000) / simSpeed),
  });
  const stages = [
    stage("PLACED", 0),
    stage("ACCEPTED", 1),
    stage("PREPARING", 2),
    // The 2 minutes before cooking come out of the handover in travel_minutes, so that delivery is when the ETA said.
    stage("OUT_FOR_DELIVERY", 2 + prep_minutes),
    stage("DELIVERED", prep_minutes + travel_minutes),
  ];
  if (!cancelled_at) return stages;
  return [
    ...stages.filter((s) => s.reached),
    { status: "CANCELLED" as const, minute: Math.floor(passed), reached: true, at: cancelled_at },
  ];
}

/** Never negative, even if this server's clock is slightly behind the one that placed the order. */
const minutesPassed = ({ placed_at }: Order, until: Date, simSpeed: number) =>
  Math.max(0, ((until.getTime() - placed_at.getTime()) * simSpeed) / 60_000);

const statusOf = (timeline: ReturnType<typeof timelineOf>) => timeline.findLast((stage) => stage.reached)!.status;

async function describeOrder(db: Db, order: Order, clock: Clock): Promise<z.output<typeof trackOrderOutput>> {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, order.restaurant_id));
  const items = await db.select().from(orderItems).where(eq(orderItems.order_id, order.id)).orderBy(asc(orderItems.dish_id));
  const timeline = timelineOf(order, clock);
  const minutesLeft = Math.ceil(order.prep_minutes + order.travel_minutes - minutesPassed(order, clock.now, clock.simSpeed));
  return trackOrderOutput.parse({
    order_id: order.id,
    status: statusOf(timeline),
    placed_at: order.placed_at.toISOString(),
    restaurant: publicRestaurant(restaurant!),
    lines: items.map((item) => ({ ...item, line_total: item.price * item.quantity })),
    total: order.total,
    address: order.address_text,
    ...(!order.cancelled_at && { eta_minutes_remaining: Math.max(0, minutesLeft) }),
    timeline: timeline.map(({ at, ...stage }) => ({ ...stage, ...(stage.reached && { at: at.toISOString() }) })),
    ...(clock.simSpeed > 1 && {
      simulation_note: `This is a simulation: orders move ${clock.simSpeed}× faster than real time, so ${clock.simSpeed} of these minutes pass in one real minute.`,
    }),
  });
}
