import type { Cart, Preview } from "@/lib/cart";
import { rupees } from "@/lib/cart";

/** Says whether two carts hold the same dishes at the same prices. */
export const contentOf = ({ lines, exclusions = [] }: Pick<Cart, "lines" | "exclusions">) =>
  JSON.stringify([lines.map(({ dish_id, quantity, price }) => [dish_id, quantity, price]), exclusions]);

/** What is different in the new preview, for someone who has read the old one. */
export function changesBetween(before: Preview, after: Preview) {
  const changes: string[] = [];
  if (before.restaurant?.name !== after.restaurant?.name) changes.push(`This is now an order from ${after.restaurant?.name}.`);
  else {
    for (const line of after.lines) {
      const old = before.lines.find(({ dish_id }) => dish_id === line.dish_id);
      if (!old) changes.push(`${line.quantity} × ${line.name} was added.`);
      else if (old.quantity !== line.quantity) changes.push(`${line.name}: ${line.quantity} instead of ${old.quantity}.`);
      if (old && old.price !== line.price) changes.push(`${line.name} now costs ${rupees(line.price)}, not ${rupees(old.price)}.`);
    }
    for (const { dish_id, name } of before.lines) if (!after.lines.some((line) => line.dish_id === dish_id)) changes.push(`${name} was removed.`);
  }
  if (before.address !== after.address) changes.push(`It goes to ${after.address}.`);
  if (before.total !== after.total) changes.push(`The total is ${rupees(after.total)}, not ${rupees(before.total)}.`);
  return changes;
}
