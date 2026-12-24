import { and, asc, type Db, desc, eq, inArray, isNull, ne, or, orderItems, orders, restaurants, type SQL } from "@twiggy/db";
import { z } from "zod";
import type { Context } from "./context.ts";
import { AppError, idText, parse } from "./errors.ts";
import { expected_delivery_at, logRefusal, orderOutput, simulation_note } from "./order.ts";
import { CITY_CENTRES, type City } from "./places.ts";
import { publicRestaurant } from "./restaurant.ts";
import { arrivalOf, realTime, simulationNote } from "./simulation.ts";
import type { User } from "./tokens.ts";
import { orderChanged } from "./watch.ts";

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
  expected_delivery_at: expected_delivery_at.optional(),
  timeline: z.array(
    z.object({
      status: z.enum(STATUSES),
      minute: z.number().describe("Minutes after placing, on the same scale as eta_minutes_remaining"),
      reached: z.boolean(),
      at: z.string().optional().describe("When it really happened, ISO 8601, UTC. Missing until it is reached"),
    }),
  ),
  simulation_note,
  other_active_orders: z
    .array(z.object({ order_id: z.string(), restaurant: z.string(), status: z.enum(STATUSES) }))
    .optional()
    .describe("The user's other orders that are still on their way, newest first. Missing when there are none"),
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
  const cancelled = await logRefusal(ctx, "cancel_order", () =>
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
  orderChanged(ctx.user.id);
  return cancelled;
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
    at: realTime(placed_at, minute, simSpeed),
  });
  const stages = [
    stage("PLACED", 0),
    stage("ACCEPTED", 1),
    stage("PREPARING", 2),
    stage("OUT_FOR_DELIVERY", departureMinute(order)),
    stage("DELIVERED", prep_minutes + travel_minutes),
  ];
  if (!cancelled_at) return stages;
  return [
    ...stages.filter((s) => s.reached),
    { status: "CANCELLED" as const, minute: Math.floor(passed), reached: true, at: cancelled_at },
  ];
}

/** The 2 minutes before cooking come out of the handover in travel_minutes, so that delivery is when the ETA said. */
const departureMinute = ({ prep_minutes }: Pick<Order, "prep_minutes">) => 2 + prep_minutes;

/** Never negative, even if this server's clock is slightly behind the one that placed the order. */
const minutesPassed = ({ placed_at }: Order, until: Date, simSpeed: number) =>
  Math.max(0, ((until.getTime() - placed_at.getTime()) * simSpeed) / 60_000);

const statusOf = (timeline: ReturnType<typeof timelineOf>) => timeline.findLast((stage) => stage.reached)!.status;
const isActive = (order: Order, clock: Clock) => !order.cancelled_at && statusOf(timelineOf(order, clock)) !== "DELIVERED";

/** Neither delivered nor cancelled (D59). */
async function otherActiveOrders(db: Db, { id, user_id }: Order, clock: Clock) {
  const rows = await db
    .select({ order: orders, restaurant: restaurants })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurant_id))
    .where(and(eq(orders.user_id, user_id), ne(orders.id, id), isNull(orders.cancelled_at)))
    .orderBy(desc(orders.placed_at));
  return rows
    .map(({ order, restaurant }) => ({
      order_id: order.id,
      restaurant: publicRestaurant(restaurant).name,
      status: statusOf(timelineOf(order, clock)),
    }))
    .filter(({ status }) => status !== "DELIVERED");
}

async function describeOrder(db: Db, order: Order, clock: Clock): Promise<z.output<typeof trackOrderOutput>> {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, order.restaurant_id));
  const items = await itemsOf(db, [order.id]);
  const others = await otherActiveOrders(db, order, clock);
  return { ...describe({ order, restaurant: restaurant!, items }, clock), ...(others.length > 0 && { other_active_orders: others }) };
}

type Loaded = { order: Order; restaurant: typeof restaurants.$inferSelect; items: (typeof orderItems.$inferSelect)[] };

const itemsOf = (db: Db, ids: string[]) =>
  db.select().from(orderItems).where(inArray(orderItems.order_id, ids)).orderBy(asc(orderItems.dish_id));

/** The order as it is at that moment. Needs no database, so that a page can be kept up to date without one. */
function describe({ order, restaurant, items }: Loaded, clock: Clock): z.output<typeof trackOrderOutput> {
  const timeline = timelineOf(order, clock);
  const minutesLeft = Math.ceil(order.prep_minutes + order.travel_minutes - minutesPassed(order, clock.now, clock.simSpeed));
  return trackOrderOutput.parse({
    order_id: order.id,
    status: statusOf(timeline),
    placed_at: order.placed_at.toISOString(),
    restaurant: publicRestaurant(restaurant),
    lines: items.map((item) => ({ ...item, line_total: item.price * item.quantity })),
    total: order.total,
    address: order.address_text,
    ...(!order.cancelled_at && {
      eta_minutes_remaining: Math.max(0, minutesLeft),
      expected_delivery_at: arrivalOf(order, clock.simSpeed),
    }),
    timeline: timeline.map(({ at, ...stage }) => ({ ...stage, ...(stage.reached && { at: at.toISOString() }) })),
    ...simulationNote(clock.simSpeed),
  });
}

/**
 * For the map (D80), so only in the live stream. The rider goes straight from the restaurant to the order's own pin, between the two times.
 * `now` lets a browser with a wrong clock show the right place. Undefined once the order is over, and for orders without a pin.
 */
function routeOf({ order, restaurant }: Loaded, clock: Clock) {
  const { lat, lng, prep_minutes, travel_minutes } = order;
  if (lat === null || lng === null || !isActive(order, clock)) return undefined;
  const centre = CITY_CENTRES[restaurant.city as City];
  const moment = (minute: number) => realTime(order.placed_at, minute, clock.simSpeed).toISOString();
  return {
    from: { lat: restaurant.lat, lng: restaurant.lng },
    to: { lat, lng },
    city: restaurant.city,
    approximate: lat === centre.lat && lng === centre.lng, // the user has set no pin
    leaves_at: moment(departureMinute(order)),
    arrives_at: moment(prep_minutes + travel_minutes),
    now: clock.now.toISOString(),
  };
}

/** The dishes of each order, for as many orders as wanted with one query. */
async function withItems(db: Db, rows: Omit<Loaded, "items">[]): Promise<Loaded[]> {
  const items = rows.length > 0 ? await itemsOf(db, rows.map(({ order }) => order.id)) : [];
  return rows.map((row) => ({ ...row, items: items.filter(({ order_id }) => order_id === row.order.id) }));
}

const ordersOf = (db: Db, user: User, where?: SQL) =>
  db
    .select({ order: orders, restaurant: restaurants })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurant_id))
    .where(and(eq(orders.user_id, user.id), where))
    .orderBy(desc(orders.placed_at));

/** Of the orders that are over. A page that loads more isn't worth its code here. */
const MOST_PAST_ORDERS = 20;

export const listOrdersInput = z.object({});
export const listOrdersOutput = z.object({ orders: z.array(trackOrderOutput.omit({ other_active_orders: true })) });

/** Those on their way first, then the latest of the others (D84). */
export async function listOrders({ db, user, now, simSpeed }: Context): Promise<z.output<typeof listOrdersOutput>> {
  const rows = await ordersOf(db, user);
  const { active = [], past = [] } = Object.groupBy(rows, ({ order }) => (isActive(order, { now, simSpeed }) ? "active" : "past"));
  const loaded = await withItems(db, [...active, ...past.slice(0, MOST_PAST_ORDERS)]);
  return { orders: loaded.map((one) => describe(one, { now, simSpeed })) };
}

/**
 * The user's active orders, and those in `known` whatever became of them (D78). Reads the database once: `at` then says
 * how they are at any later moment, and `next` when that changes.
 */
export async function liveOrders({ db, user, now, simSpeed }: Pick<Context, "db" | "user" | "now" | "simSpeed">, known: string[] = []) {
  const rows = await ordersOf(db, user, or(isNull(orders.cancelled_at), inArray(orders.id, known)));
  const loaded = await withItems(db, rows.filter(({ order }) => known.includes(order.id) || isActive(order, { now, simSpeed })));
  return {
    ids: loaded.map(({ order }) => order.id),
    at: (moment: Date) => ({
      orders: loaded.map((one) => {
        const route = routeOf(one, { now: moment, simSpeed });
        return { ...describe(one, { now: moment, simSpeed }), ...(route && { route }) };
      }),
    }),
    /** Undefined when all of them are delivered or cancelled. */
    next: (moment: Date) => {
      const ahead = loaded.flatMap(({ order }) => timelineOf(order, { now: moment, simSpeed })).filter(({ reached }) => !reached);
      return ahead.length > 0 ? new Date(Math.min(...ahead.map(({ at }) => at.getTime()))) : undefined;
    },
  };
}
