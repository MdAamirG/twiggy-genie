// Orders that friends fill together through a shared link (D17, D121). For the web app only: neither /mcp nor Genie has them.
import { randomBytes } from "node:crypto";
import { and, asc, type Db, dishes, eq, groupItems, groupMembers, groups, inArray, orders, restaurants, users } from "@twiggy/db";
import { z } from "zod";
import { describeCart, dishRefusal, type Line, MAX_QUANTITY, requireNoBlockedLines } from "./cart.ts";
import type { Context } from "./context.ts";
import { blockedReason, type Eater } from "./dietary.ts";
import { eaterOf } from "./eater.ts";
import { AppError, idText, parse } from "./errors.ts";
import { type Basket, logRefusal, place, placeOrderInput, preview, previewOrderInput } from "./order.ts";
import { publicRestaurant, restaurantOutput } from "./restaurant.ts";
import { arrivalOf } from "./simulation.ts";
import type { User } from "./tokens.ts";

const OPEN_MS = 2 * 60 * 60 * 1000;
const MAX_MEMBERS = 20;

const group_id = idText().describe("From the link");
export const startGroupInput = z.object({ restaurant_id: idText() });
export const groupInput = z.object({ group_id });
export const groupItemInput = z.object({
  group_id,
  dish_id: idText(),
  quantity: z.number().int().describe("How many this person has then. 0 removes the dish"),
  member_id: idText().optional().describe("Someone else, whose dish the host removes. Leave it out for your own"),
});
export const previewGroupInput = z.object({ group_id, budget: previewOrderInput.shape.budget });
export const placeGroupInput = placeOrderInput.extend({ group_id });

export const groupOutput = z.object({
  group_id: z.string(),
  status: z.enum(["open", "ordered", "expired"]),
  expires_at: z.string().describe("ISO 8601, UTC"),
  restaurant: restaurantOutput,
  host: z.string(),
  joined: z.boolean().describe("Until you join, members and lines stay empty"),
  is_host: z.boolean(),
  members: z.array(z.object({ member_id: z.string(), name: z.string(), is_you: z.boolean(), is_host: z.boolean() })),
  lines: z.array(
    z.object({
      member_id: z.string(),
      added_by: z.string(),
      is_yours: z.boolean(),
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      price: z.number().describe("Rupees, for one"),
      line_total: z.number(),
      blocked_reason: z.string().optional().describe("Why this can no longer be ordered. It must be removed first"),
    }),
  ),
  total: z.number().describe("Rupees"),
  order: z
    .object({ order_id: z.string().optional().describe("Only for the host"), expected_delivery_at: z.string().optional().describe("Missing if it was cancelled") })
    .optional(),
});
export type Group = z.output<typeof groupOutput>;

type Row = typeof groups.$inferSelect;
type Member = { id: string; user: User };
type GroupLine = Line & { member: Member; blocked?: string };

const nameOf = (user: User) => user.name ?? "Guest";
const hostOnly = (what: string) => new AppError("NOT_THE_HOST", `Only the person who started this group order can ${what}.`);

async function groupOf(db: Db, id: string, lock = false): Promise<Row> {
  const query = db.select().from(groups).where(eq(groups.id, id));
  const [group] = await (lock ? query.for("update") : query);
  if (!group) throw new AppError("GROUP_NOT_FOUND", "There is no group order with this link.");
  return group;
}

const orderOf = async (db: Db, group: Row) => (await db.select().from(orders).where(eq(orders.group_id, group.id)))[0];

async function requireOpen(db: Db, group: Row, now: Date) {
  if (await orderOf(db, group)) throw new AppError("GROUP_CLOSED", "This group order has been placed, so it can't be changed any more.");
  if (now >= group.expires_at) throw new AppError("GROUP_CLOSED", "This group order has expired. Start a new one.");
}

const membersOf = (db: Db, group: Row): Promise<Member[]> =>
  db
    .select({ id: groupMembers.id, user: users })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.user_id))
    .where(eq(groupMembers.group_id, group.id))
    .orderBy(asc(groupMembers.joined_at), asc(groupMembers.id));

/** Each line judged for whoever added it, by their diet and allergies as they are now. */
async function linesOf(db: Db, members: Member[]): Promise<{ lines: GroupLine[]; eaters: Map<string, Eater> }> {
  const rows = await db
    .select({ member_id: groupItems.member_id, quantity: groupItems.quantity, dish: dishes, restaurant: restaurants })
    .from(groupItems)
    .innerJoin(dishes, eq(dishes.id, groupItems.dish_id))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurant_id))
    .where(inArray(groupItems.member_id, members.map(({ id }) => id)))
    .orderBy(asc(dishes.id), asc(groupItems.member_id));
  const eaters = new Map<string, Eater>();
  for (const { id, user } of members) {
    if (rows.some(({ member_id }) => member_id === id)) eaters.set(id, await eaterOf(db, user));
  }
  const lines = rows.map(({ member_id, ...line }) => ({
    ...line,
    member: members.find(({ id }) => id === member_id)!,
    blocked: blockedReason(line.dish, eaters.get(member_id)!),
  }));
  return { lines, eaters };
}

export async function startGroup(ctx: Context, input: unknown): Promise<Group> {
  const { db, user, now } = ctx;
  const { restaurant_id } = parse(startGroupInput, input);
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurant_id));
  if (!restaurant) throw new AppError("RESTAURANT_NOT_FOUND", "There is no such restaurant.");
  const id = randomBytes(16).toString("base64url");
  await db.transaction(async (tx) => {
    await tx.insert(groups).values({ id, host_id: user.id, restaurant_id, expires_at: new Date(now.getTime() + OPEN_MS), created_at: now });
    await tx.insert(groupMembers).values({ group_id: id, user_id: user.id, joined_at: now });
  });
  return viewGroup(ctx, { group_id: id });
}

export async function joinGroup(ctx: Context, input: unknown): Promise<Group> {
  const { db, user, now } = ctx;
  const { group_id } = parse(groupInput, input);
  await db.transaction(async (tx) => {
    const group = await groupOf(tx, group_id, true);
    const members = await membersOf(tx, group);
    if (members.some((member) => member.user.id === user.id)) return;
    await requireOpen(tx, group, now);
    if (members.length >= MAX_MEMBERS) throw new AppError("GROUP_FULL", `This group order already has ${MAX_MEMBERS} people.`);
    await tx.insert(groupMembers).values({ group_id, user_id: user.id, joined_at: now });
  });
  return viewGroup(ctx, { group_id });
}

/**
 * Members see each other's names and dishes. Why a dish is blocked is told only to whoever added it, since it gives away an allergy, and
 * the address, the budget and the order itself are the host's alone.
 */
export async function viewGroup(ctx: Context, input: unknown): Promise<Group> {
  const { db, user, now } = ctx;
  const { group_id } = parse(groupInput, input);
  const group = await groupOf(db, group_id);
  const [everyone, order, [restaurant]] = await Promise.all([
    membersOf(db, group),
    orderOf(db, group),
    db.select().from(restaurants).where(eq(restaurants.id, group.restaurant_id)),
  ]);
  const joined = everyone.some((member) => member.user.id === user.id);
  const is_host = group.host_id === user.id;
  const members = joined ? everyone : [];
  const { lines } = await linesOf(db, members);
  const status = order ? "ordered" : now >= group.expires_at ? "expired" : "open";
  return groupOutput.parse({
    group_id,
    status,
    expires_at: group.expires_at.toISOString(),
    restaurant: publicRestaurant(restaurant!),
    host: nameOf(everyone.find((member) => member.user.id === group.host_id)!.user),
    ...{ joined, is_host },
    members: members.map((member) => ({
      ...{ member_id: member.id, name: nameOf(member.user) },
      ...{ is_you: member.user.id === user.id, is_host: member.user.id === group.host_id },
    })),
    lines: lines.map(({ member, dish, quantity, blocked }) => {
      const is_yours = member.user.id === user.id;
      return {
        ...{ member_id: member.id, added_by: nameOf(member.user), is_yours, dish_id: dish.id, name: dish.name, quantity },
        ...{ price: dish.price, line_total: dish.price * quantity },
        ...(blocked && status === "open" && { blocked_reason: is_yours ? blocked : `It no longer fits what ${nameOf(member.user)} can eat.` }),
      };
    }),
    total: lines.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0),
    ...(order &&
      joined && { order: { ...(is_host && { order_id: order.id }), ...(!order.cancelled_at && { expected_delivery_at: arrivalOf(order, ctx.simSpeed) }) } }),
  });
}

/** Sets how many of a dish someone has. A dish is checked against the person who adds it (G-GROUP), and only they can add it. */
export async function setGroupItem(ctx: Context, input: unknown): Promise<Group> {
  const { db, user, now } = ctx;
  const { group_id, dish_id, quantity, member_id } = parse(groupItemInput, input);
  await logRefusal(ctx, "group_item", () =>
    db.transaction(async (tx) => {
      const group = await groupOf(tx, group_id, true); // so that it can't be ordered in between
      const members = await membersOf(tx, group);
      const you = members.find((member) => member.user.id === user.id);
      if (!you) throw new AppError("NOT_JOINED", "Join this group order first.");
      await requireOpen(tx, group, now);
      const theirs = member_id !== undefined && member_id !== you.id;
      if (theirs && group.host_id !== user.id) throw hostOnly("remove what others added");
      if (theirs && quantity !== 0) throw new AppError("VALIDATION_ERROR", "You can remove what others added, but not add to it: it was checked for what they can eat.");

      if (quantity === 0) {
        const member = members.find(({ id }) => id === (member_id ?? you.id));
        if (member) await tx.delete(groupItems).where(and(eq(groupItems.member_id, member.id), eq(groupItems.dish_id, dish_id)));
        return;
      }
      const [item] = await tx
        .select({ dish: dishes, restaurant: restaurants })
        .from(dishes)
        .innerJoin(restaurants, eq(dishes.restaurant_id, restaurants.id))
        .where(eq(dishes.id, dish_id));
      const refused = dishRefusal(ctx, { dish_id, quantity }, item, await eaterOf(tx, user));
      if (refused) throw refused;
      if (quantity > MAX_QUANTITY) throw new AppError("INVALID_QUANTITY", `At most ${MAX_QUANTITY} of a dish for one person.`);
      if (item!.dish.restaurant_id !== group.restaurant_id) {
        throw new AppError("DIFFERENT_RESTAURANT", "This group order is from another restaurant.");
      }
      await tx
        .insert(groupItems)
        .values({ member_id: you.id, dish_id, quantity })
        .onConflictDoUpdate({ target: [groupItems.member_id, groupItems.dish_id], set: { quantity } });
    }),
  );
  return viewGroup(ctx, { group_id });
}

/** Nobody in particular: each line has been judged for its own eater already. */
const ANYONE: Eater = { diet: "nonveg", allergens: [], exclusions: [] };

/** What the group has chosen, for the same preview and order as anyone's own cart. Only the host gets this far. */
const basketOf = (group_id: string): Basket => ({
  group_id,
  open: async (tx, host) => {
    const group = await groupOf(tx, group_id, true);
    if (group.host_id !== host.id) throw hostOnly("order it");
    return {
      load: async (ctx) => {
        await requireOpen(tx, group, ctx.now);
        // Nobody can save a new allergy until the order is placed.
        const inGroup = tx.select({ id: groupMembers.user_id }).from(groupMembers).where(eq(groupMembers.group_id, group_id));
        await tx.select({ id: users.id }).from(users).where(inArray(users.id, inGroup)).orderBy(asc(users.id)).for("share");
        const { lines, eaters } = await linesOf(tx, await membersOf(tx, group));
        const blocked = lines.filter((line) => line.blocked);
        if (blocked.length > 0) {
          const list = blocked.map(({ dish, member }) => `${dish.name}, added by ${nameOf(member.user)}`).join("; ");
          throw new AppError("CART_BLOCKED", `Some dishes no longer fit what the person who added them can eat. Remove them first: ${list}.`);
        }
        const merged = [...Map.groupBy(lines, ({ dish }) => dish.id).values()].map((same) => ({
          ...{ dish: same[0]!.dish, restaurant: same[0]!.restaurant },
          quantity: same.reduce((sum, { quantity }) => sum + quantity, 0),
        }));
        const cart = describeCart(ctx, merged, ANYONE);
        requireNoBlockedLines(cart); // the restaurant may have closed
        return { lines: merged, cart, agreed: [group_id, lines.map(({ member, dish, quantity }) => [member.id, dish.id, quantity, dish.price]), [...eaters]] };
      },
      clear: () => Promise.resolve(), // the order itself closes the group
    };
  },
});

export function previewGroup(ctx: Context, input: unknown) {
  const { group_id, budget } = parse(previewGroupInput, input);
  return preview(ctx, budget, basketOf(group_id));
}

export function placeGroup(ctx: Context, input: unknown) {
  const { group_id, ...consent } = parse(placeGroupInput, input);
  return place(ctx, consent, basketOf(group_id));
}
