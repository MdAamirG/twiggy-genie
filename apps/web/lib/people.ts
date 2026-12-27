/** One person of a group order. The API puts the host, whose order it is, first. */
export type Person = { name: string; is_you: boolean; lines: Line[]; subtotal: number };
type Dish = { dish_id: string; quantity: number };
type Line = Dish & { name: string; price: number; line_total: number };

const count = (lines: Dish[]) => lines.reduce((sum, { quantity }) => sum + quantity, 0);
const dishes = (n: number) => `${n} ${n === 1 ? "dish" : "dishes"}`;

export const yoursOf = (people: Person[]) => people.find(({ is_you }) => is_you)?.lines ?? [];
/** The demo users' names say so on their own pages already. */
export const shortName = (name: string) => name.replace("Demo: ", "").trim();

/** The user's own dishes and how many the guests have, so that nobody takes a guest's dish for the user's. */
export function dishLine(people: Person[]) {
  const yours = yoursOf(people);
  const guests = count(people.filter(({ is_you }) => !is_you).flatMap(({ lines }) => lines));
  if (yours.length === 0) return `${dishes(guests)} from guests`;
  return `Your dishes: ${yours.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")} + ${guests} from guests`;
}

/** What "Order again" did with a group order. A guest's dish that suits the user goes in too, and then it says so. Undefined when nothing went in. */
export function addedAgain(people: Person[], added: Dish[]) {
  const yours = yoursOf(people);
  const own = added.reduce((sum, { dish_id, quantity }) => sum + Math.min(quantity, count(yours.filter((line) => line.dish_id === dish_id))), 0);
  const theirs = count(added) - own;
  if (own === 0) return theirs === 0 ? undefined : `Added ${dishes(theirs)} of your guests from the group order.`;
  return `Added your dishes from the group order${theirs === 0 ? "" : `, and ${dishes(theirs)} of your guests`}.`;
}
