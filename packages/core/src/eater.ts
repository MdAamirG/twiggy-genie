import { carts, type Db, eq } from "@twiggy/db";
import type { Allergen, Eater } from "./dietary.ts";
import type { User } from "./tokens.ts";

/**
 * Everything the user must avoid: their profile, what they said in chat earlier (kept on the cart), and what they said
 * in this call. Every tool that decides whether a dish is safe asks here, so that they all agree.
 */
export async function eaterOf(db: Db, user: User, said: readonly Allergen[] = []): Promise<Eater> {
  const [cart] = await db.select().from(carts).where(eq(carts.user_id, user.id));
  return {
    diet: user.diet,
    allergens: user.allergens,
    exclusions: [...new Set([...(cart?.exclude_allergens ?? []), ...said])].sort(),
  };
}
