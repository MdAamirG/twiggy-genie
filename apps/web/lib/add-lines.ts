type Line = { dish_id: string; name: string; quantity: number };
type Refusal = { code?: string; details?: { cart?: { restaurant: string; dishes: string } } };

/**
 * Puts dishes into the cart one by one, by the same call as an Add button, so that core checks each again: a diet or an allergy may have changed
 * since they were last ordered. `old` is the cart that would have to go, and then nothing was added.
 */
export async function addLines<L extends Line, C>(lines: L[], { replace, exclude_allergens }: { replace: boolean; exclude_allergens?: string[] }, add: (body: object) => Promise<C>) {
  let cart: C | undefined;
  const refused: { line: L; error: unknown }[] = [];
  for (const line of lines) {
    try {
      // Only the first dish may replace the old cart.
      cart = await add({ dish_id: line.dish_id, quantity: line.quantity, replace_cart: replace && !cart, exclude_allergens });
    } catch (error) {
      const { code, details } = error as Refusal;
      if (code === "DIFFERENT_RESTAURANT" && !cart) return { cart, refused: [], old: details?.cart };
      refused.push({ line, error });
    }
  }
  return { cart, refused };
}
