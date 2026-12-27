// Who ordered what in a group order, for the host's own pages. Only shown: what was ordered, and for whom it was checked, is in order.ts and group.ts.
import { asc, type Db, eq, groupItems, groupMembers, groups, inArray, type orderItems, type orders, users } from "@twiggy/db";
import { z } from "zod";

export const personOutput = z.object({
  name: z.string(),
  is_you: z.boolean(),
  lines: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), price: z.number().describe("Rupees, for one"), line_total: z.number() })),
  subtotal: z.number().describe("Rupees"),
});
export type Person = z.output<typeof personOutput>;

type Item = Pick<typeof orderItems.$inferSelect, "dish_id" | "name" | "quantity" | "price">;
type Taken = { dish_id: string; quantity: number };
export type Party = { name: string | null; is_host: boolean; took: Taken[] }[];

/**
 * The dishes of an order by person, the host first. They are the names and prices that were ordered. What nobody has any more, because their
 * account is gone, is a guest's. Undefined when only the host ordered.
 */
export function peopleOf(items: Item[], party: Party): Person[] | undefined {
  const linesOf = (took: Taken[]) =>
    items.flatMap(({ dish_id, name, price }) => {
      const quantity = took.filter((one) => one.dish_id === dish_id).reduce((sum, one) => sum + one.quantity, 0);
      return quantity > 0 ? [{ dish_id, name, quantity, price, line_total: price * quantity }] : [];
    });
  const all = party.flatMap(({ took }) => took);
  const left = items.map(({ dish_id, quantity }) => ({ dish_id, quantity: quantity - all.filter((one) => one.dish_id === dish_id).reduce((sum, one) => sum + one.quantity, 0) }));
  const guests = [...party.filter(({ is_host }) => !is_host), { name: null, took: left }].map(({ name, took }) => ({ name, lines: linesOf(took) })).filter(({ lines }) => lines.length > 0);
  if (guests.length === 0) return undefined;

  const host = party.find(({ is_host }) => is_host);
  let unnamed = 0;
  return [
    { name: host?.name ?? "You", is_you: true, lines: linesOf(host?.took ?? []) },
    ...guests.map(({ name, lines }) => ({ name: name && name !== "Guest" ? name : `Guest ${++unnamed}`, is_you: false, lines })),
  ].map((person) => ({ ...person, subtotal: person.lines.reduce((sum, { line_total }) => sum + line_total, 0) }));
}

/** Who is in the group of each of these orders, in the order in which they joined. */
export async function partiesOf(db: Db, of: Pick<typeof orders.$inferSelect, "group_id">[]): Promise<Map<string, Party>> {
  const ids = of.flatMap(({ group_id }) => group_id ?? []);
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ group_id: groups.id, host_id: groups.host_id, user_id: users.id, name: users.name, dish_id: groupItems.dish_id, quantity: groupItems.quantity })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.group_id))
    .innerJoin(users, eq(users.id, groupMembers.user_id))
    .leftJoin(groupItems, eq(groupItems.member_id, groupMembers.id))
    .where(inArray(groups.id, ids))
    .orderBy(asc(groupMembers.joined_at), asc(groupMembers.id));
  const byGroup = Map.groupBy(rows, ({ group_id }) => group_id);
  return new Map(
    [...byGroup].map(([id, its]) => [
      id,
      [...Map.groupBy(its, ({ user_id }) => user_id).values()].map((own) => ({
        ...{ name: own[0]!.name, is_host: own[0]!.user_id === own[0]!.host_id },
        took: own.flatMap(({ dish_id, quantity }) => (dish_id !== null && quantity !== null ? [{ dish_id, quantity }] : [])),
      })),
    ]),
  );
}
