import { expect, test } from "vitest";
import { type Cart, requireNoBlockedLines } from "./cart.ts";

const line = (dish_id: string, blocked_reason?: string) => ({
  dish_id,
  name: `Dish ${dish_id}`,
  quantity: 1,
  price: 100,
  line_total: 100,
  blocked_reason,
});
const cart = (...lines: Cart["lines"]): Cart => ({ lines, total: 100 * lines.length, exclusions: [], warnings: [] });

test("G-STALE: the blocked-cart check lists every blocked line, not only the first", () => {
  const blocked = cart(line("D1", "Contains soy."), line("D2"), line("D3", "Contains egg."));

  expect(() => requireNoBlockedLines(blocked)).toThrow(
    expect.objectContaining({
      code: "CART_BLOCKED",
      message: expect.stringMatching(/Dish D1.*Contains soy.*Dish D3.*Contains egg/) as string,
      details: {
        blocked: [
          { dish_id: "D1", name: "Dish D1", blocked_reason: "Contains soy." },
          { dish_id: "D3", name: "Dish D3", blocked_reason: "Contains egg." },
        ],
      },
    }),
  );
});

test("a cart without blocked lines passes", () => {
  expect(() => requireNoBlockedLines(cart(line("D2")))).not.toThrow();
});
