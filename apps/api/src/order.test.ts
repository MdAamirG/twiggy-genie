import { userForToken } from "@twiggy/core";
import { auditLog, dishes, eq, orders, restaurants, users } from "@twiggy/db";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
const strict = await startApi({ enforceOpenHours: true });
afterAll(() => Promise.all([api.stop(), strict.stop()]));

type Preview = {
  confirmation_id: string;
  expires_in_s: number;
  lines: { dish_id: string; quantity: number }[];
  total: number;
  needs_acknowledgement: boolean;
  acknowledgement_reasons: string[];
};
type Order = { order_id: string; status: string; total: number; warnings: string[] };
type Cart = { lines: { dish_id: string; quantity: number }[]; exclusions: string[] };

async function shopper(profile: object = {}, on = api) {
  const { token, call, succeed, fail } = await on.connectUser(profile);
  return {
    id: (await userForToken(on.db, on.clock.now, token))!.id,
    add: (dish_id: string, args: object = {}) => succeed<Cart>("add_to_cart", { dish_id, ...args }),
    refusedAdd: (dish_id: string, args: object = {}) => fail("add_to_cart", { dish_id, ...args }),
    view: () => succeed<Cart>("view_cart"),
    preview: (args: object = {}) => succeed<Preview>("preview_order", args),
    refusedPreview: (args: object = {}) => fail("preview_order", args),
    place: (confirmation_id: string, args: object = {}) => succeed<Order>("place_order", { confirmation_id, ...args }),
    /** Either outcome, for calls that race. */
    tryPlace: async (confirmation_id: string) =>
      JSON.parse((await call("place_order", { confirmation_id })).text) as Order | { error: object },
    refusedPlace: (confirmation_id: unknown, args: object = {}) => fail("place_order", { confirmation_id, ...args }),
  };
}

const at = (time: string) => new Date(`2026-12-22T${time}+05:30`);
// All from R001 in Bengaluru, and without allergens unless noted.
const DOSA = "D0001"; // ₹343
const IDLI = "D0005"; // ₹286
const UPMA = "D0003"; // gluten and tree nuts
const PEANUT_RICE = "D0010";
const CHICKEN = "D0002";
const CUSTARD = "D0559"; // ₹100, from R023 in Pune

const ordersOf = (userId: string) => api.db.select().from(orders).where(eq(orders.user_id, userId));
const setProfile = (userId: string, change: Partial<typeof users.$inferInsert>) =>
  api.db.update(users).set(change).where(eq(users.id, userId));

beforeEach(() => {
  api.clock.now = at("12:00:00");
});

describe("from preview to order", () => {
  test.each(["03:00:00", "12:00:00"])("D0001 is previewed and placed at %s", async (time) => {
    api.clock.now = at(time);
    const user = await shopper();
    await user.add(DOSA);
    const preview = await user.preview();

    expect(preview).toEqual({
      confirmation_id: expect.stringMatching(/^cf_.{20,}$/) as string,
      expires_in_s: 300,
      restaurant: expect.objectContaining({ id: "R001", name: "Chaat Hub 1" }) as object,
      lines: [{ dish_id: DOSA, name: "Mysore Masala Dosa", quantity: 1, price: 343, line_total: 343 }],
      total: 343,
      eta_min: expect.any(Number) as number,
      address: "Test address, Bengaluru",
      exclusions: [],
      warnings: [],
      needs_acknowledgement: false,
      acknowledgement_reasons: [],
    });

    const { confirmation_id, expires_in_s, needs_acknowledgement, acknowledgement_reasons, exclusions, ...agreed } = preview as
      Preview & { exclusions: string[] };
    expect(await user.place(confirmation_id)).toEqual({
      ...agreed,
      order_id: expect.stringMatching(/^ord_.+/) as string,
      status: "PLACED",
      placed_at: api.clock.now.toISOString(),
      expected_delivery_at: expect.any(String) as string,
    });
    expect((await user.view()).lines).toEqual([]);
  });
});

describe("what can be previewed", () => {
  test("an empty cart can't", async () => {
    expect(await (await shopper()).refusedPreview()).toMatchObject({ code: "CART_EMPTY" });
  });

  test("G-STALE, G-ALG: blocked lines can't, and every one is listed", async () => {
    const user = await shopper();
    await user.add(PEANUT_RICE);
    await user.add(UPMA);
    await user.add(DOSA, { exclude_allergens: ["nuts"] });
    const error = await user.refusedPreview();

    expect(error).toMatchObject({
      code: "CART_BLOCKED",
      details: {
        blocked: [
          { dish_id: UPMA, blocked_reason: "Contains tree nut." },
          { dish_id: PEANUT_RICE, blocked_reason: "Contains peanut." },
        ],
      },
    });
    expect((await user.view()).lines).toHaveLength(3);
  });

  test("G-OPEN: a restaurant that stopped taking orders can't", async () => {
    strict.clock.now = at("12:00:00");
    const user = await shopper({}, strict);
    await user.add(DOSA);
    strict.clock.now = at("23:30:00");

    expect(await user.refusedPreview()).toMatchObject({ code: "CART_BLOCKED" });
  });

  test.each([null, "  "])("without an address (%j) it can't, though the cart works", async (address_text) => {
    const user = await shopper();
    await setProfile(user.id, { address_text });
    await user.add(DOSA);

    expect(await user.refusedPreview()).toMatchObject({ code: "ADDRESS_REQUIRED" });
  });
});

describe("G-CONF: only a real, unexpired, unused confirmation for this exact cart places an order", () => {
  test.each([
    ["invented", "cf_made_up", "CONFIRMATION_INVALID"],
    ["empty", "", "CONFIRMATION_INVALID"],
    ["missing", undefined, "VALIDATION_ERROR"],
    ["not text", 1, "VALIDATION_ERROR"],
  ])("%s", async (_name, id, code) => {
    const user = await shopper();
    await user.add(DOSA);

    expect(await user.refusedPlace(id)).toMatchObject({ code });
    expect(await ordersOf(user.id)).toEqual([]);
  });

  test("G-ISO: another user's is refused like an invented one, and stays usable by its owner", async () => {
    const [owner, stranger] = [await shopper(), await shopper()];
    await owner.add(DOSA);
    await stranger.add(DOSA);
    const { confirmation_id } = await owner.preview();

    expect(await stranger.refusedPlace(confirmation_id)).toEqual(await stranger.refusedPlace("cf_made_up"));
    expect((await owner.place(confirmation_id)).status).toBe("PLACED");
    expect(await stranger.refusedPlace(confirmation_id)).toMatchObject({ code: "CONFIRMATION_INVALID" });
  });

  test("it works until 5 minutes have passed, and not after", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const { confirmation_id } = await user.preview();

    api.clock.now = at("12:05:00");
    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CONFIRMATION_EXPIRED" });
    api.clock.now = at("12:04:59");
    expect((await user.place(confirmation_id)).status).toBe("PLACED");
  });

  test("a used one returns the order it placed, even after it has expired or a new cart was filled", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const { confirmation_id } = await user.preview();
    const { order_id } = await user.place(confirmation_id);
    const used = { code: "CONFIRMATION_USED", details: { order_id } };

    expect(await user.refusedPlace(confirmation_id)).toMatchObject(used);
    await user.add(DOSA);
    api.clock.now = at("13:00:00");
    expect(await user.refusedPlace(confirmation_id)).toMatchObject(used);
    expect(await ordersOf(user.id)).toHaveLength(1);
    expect((await user.view()).lines).toHaveLength(1);
  });

  test("placing an order voids the user's other previews, even if the same dishes are added again", async () => {
    const [user, other] = [await shopper(), await shopper()];
    await user.add(DOSA);
    await other.add(DOSA);
    const [first, second, others] = [await user.preview(), await user.preview(), await other.preview()];
    await user.place(first.confirmation_id);

    expect(await user.refusedPlace(second.confirmation_id)).toMatchObject({ code: "CONFIRMATION_INVALID" });
    await user.add(DOSA);
    expect(await user.refusedPlace(second.confirmation_id)).toMatchObject({ code: "CONFIRMATION_INVALID" });
    expect(await ordersOf(user.id)).toHaveLength(1);
    expect((await other.place(others.confirmation_id)).status).toBe("PLACED");
  });

  test("a used one still returns its order after a later order is placed", async () => {
    const user = await shopper();
    const placeOne = async () => {
      await user.add(DOSA);
      const { confirmation_id } = await user.preview();
      return { confirmation_id, order_id: (await user.place(confirmation_id)).order_id };
    };
    const { confirmation_id, order_id } = await placeOne();
    await placeOne();

    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CONFIRMATION_USED", details: { order_id } });
  });

  test("changing the cart refuses it; changing it back makes it work again", async () => {
    const user = await shopper({ budget: null });
    await user.add(DOSA);
    await user.add(IDLI);
    const { confirmation_id } = await user.preview();

    await user.add(DOSA, { mode: "set", quantity: 2 });
    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_CHANGED" });
    await user.add(DOSA, { mode: "set", quantity: 0 });
    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_CHANGED" });
    await user.add(DOSA);
    expect((await user.place(confirmation_id)).status).toBe("PLACED");
  });

  test("an emptied cart refuses it", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const { confirmation_id } = await user.preview();
    await user.add(DOSA, { mode: "set", quantity: 0 });

    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_CHANGED" });
  });

  test.each([{ address_text: "221B Baker Street" }, { lat: 13 }])("a new delivery address refuses it: %j", async (change) => {
    const user = await shopper();
    await user.add(DOSA);
    const { confirmation_id } = await user.preview();
    await setProfile(user.id, change);

    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_CHANGED" });
  });

  test("a new price refuses it", async () => {
    const user = await shopper();
    await user.add(IDLI);
    const { confirmation_id } = await user.preview();
    const setPrice = (price: number) => api.db.update(dishes).set({ price }).where(eq(dishes.id, IDLI));
    try {
      await setPrice(287);
      expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_CHANGED" });
    } finally {
      await setPrice(286);
    }
  });
});

describe("G-ALG, G-DIET, G-OPEN: safety is checked again when placing", () => {
  test("an allergy said after the preview blocks the order, even if the dish it came with was refused", async () => {
    const user = await shopper();
    await user.add(UPMA);
    const { confirmation_id } = await user.preview();
    await user.refusedAdd(PEANUT_RICE, { exclude_allergens: ["nuts"] });

    expect(await user.refusedPlace(confirmation_id)).toMatchObject({
      code: "CART_BLOCKED",
      details: { blocked: [{ dish_id: UPMA, blocked_reason: "Contains tree nut." }] },
    });
    expect(await ordersOf(user.id)).toEqual([]);
  });

  test.each([
    ["an allergy", UPMA, { allergens: ["gluten"] }],
    ["a diet", CHICKEN, { diet: "veg" as const }],
  ])("%s added to the profile after the preview", async (_name, dish, change) => {
    const user = await shopper();
    await user.add(dish);
    const { confirmation_id } = await user.preview();
    await setProfile(user.id, change);

    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_BLOCKED" });
  });

  test("a restaurant that stopped taking orders after the preview", async () => {
    strict.clock.now = at("22:58:00");
    const user = await shopper({}, strict);
    await user.add(DOSA);
    const { confirmation_id } = await user.preview();
    strict.clock.now = at("23:01:00");

    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_BLOCKED" });
  });
});

test("G-OPEN: once is_open turns false, the cart can't be previewed or placed", async () => {
  const user = await shopper();
  await user.add(DOSA);
  const { confirmation_id } = await user.preview();
  const setOpen = (is_open: boolean) => api.db.update(restaurants).set({ is_open }).where(eq(restaurants.id, "R001"));
  try {
    await setOpen(false);
    expect(await user.refusedPreview()).toMatchObject({ code: "CART_BLOCKED" });
    expect(await user.refusedPlace(confirmation_id)).toMatchObject({ code: "CART_BLOCKED" });
  } finally {
    await setOpen(true);
  }
  expect((await user.place(confirmation_id)).status).toBe("PLACED");
});

describe("G-HIGH, G-BUDGET: large or over-budget totals need the exact total", () => {
  const twoDosas = async (profile: object) => {
    const user = await shopper(profile);
    await user.add(DOSA, { quantity: 2 }); // ₹686
    return user;
  };

  test("G-HIGH: exactly ₹2,000 needs nothing, and more than that does", async () => {
    const user = await shopper({ city: "Pune", budget: null });
    await user.add(CUSTARD, { quantity: 20 });
    expect(await user.preview()).toMatchObject({ total: 2000, needs_acknowledgement: false, acknowledgement_reasons: [] });

    await user.add("D0562");
    const preview = await user.preview();
    expect(preview).toMatchObject({
      total: 2100,
      needs_acknowledgement: true,
      acknowledgement_reasons: [expect.stringContaining("₹2,000")],
    });
    expect(await user.refusedPlace(preview.confirmation_id)).toMatchObject({
      code: "ACKNOWLEDGEMENT_REQUIRED",
      details: { total: 2100 },
    });
    expect((await user.place(preview.confirmation_id, { acknowledge_total: 2100 })).total).toBe(2100);
  });

  test.each([
    ["the profile's budget, exactly", { budget: 686 }, {}, undefined],
    ["the profile's budget, exceeded", { budget: 685 }, {}, "₹685"],
    ["a lower limit in the request", { budget: 1000 }, { budget: 685 }, "₹685"],
    ["the request's limit, exactly", { budget: 1000 }, { budget: 686 }, undefined],
    ["a higher limit in the request changes nothing", { budget: 500 }, { budget: 100000 }, "₹500"],
    ["a limit in the request, and none in the profile", { budget: null }, { budget: 300 }, "₹300"],
    ["no limit at all", { budget: null }, {}, undefined],
  ])("G-BUDGET: %s", async (_name, profile, args, limit) => {
    const preview = await (await twoDosas(profile)).preview(args);

    expect(preview.needs_acknowledgement).toBe(limit !== undefined);
    expect(preview.acknowledgement_reasons).toEqual(limit ? [expect.stringContaining(limit)] : []);
  });

  test("both reasons are given when both apply", async () => {
    const user = await shopper({ city: "Pune", budget: 500 });
    await user.add(CUSTARD, { quantity: 20 });
    await user.add("D0562");

    expect((await user.preview()).acknowledgement_reasons).toEqual([
      expect.stringContaining("₹2,000"),
      expect.stringContaining("₹500"),
    ]);
  });

  test("a missing or wrong total is refused and leaves the confirmation usable", async () => {
    const user = await twoDosas({ budget: 500 });
    const { confirmation_id } = await user.preview();

    for (const args of [{}, { acknowledge_total: 685 }, { acknowledge_total: 687 }, { acknowledge_total: 685.5 }]) {
      expect(await user.refusedPlace(confirmation_id, args)).toMatchObject({ code: "ACKNOWLEDGEMENT_REQUIRED" });
    }
    expect((await user.view()).lines).toHaveLength(1);
    expect((await user.place(confirmation_id, { acknowledge_total: 686 })).status).toBe("PLACED");
  });

  test("the exact total is accepted on the first call, also when it wasn't needed", async () => {
    const over = await twoDosas({ budget: 500 });
    const within = await twoDosas({ budget: 1000 });

    for (const user of [over, within]) {
      const { confirmation_id, total } = await user.preview();
      expect((await user.place(confirmation_id, { acknowledge_total: total })).status).toBe("PLACED");
    }
  });
});

describe("G-CHAT: an allergy said after the last dish was added", () => {
  test("blocks the preview, and stays on the cart although the preview was refused", async () => {
    const user = await shopper();
    await user.add(UPMA);
    const agreed = await user.preview();

    expect(await user.refusedPreview({ exclude_allergens: ["cashews"] })).toMatchObject({ code: "CART_BLOCKED" });
    expect((await user.view()).exclusions).toEqual(["tree_nut"]);
    expect(await user.refusedPreview()).toMatchObject({ code: "CART_BLOCKED" });
    expect(await user.refusedPlace(agreed.confirmation_id)).toMatchObject({ code: "CART_BLOCKED" });
    expect(await ordersOf(user.id)).toEqual([]);
  });

  test("cancels an earlier preview of a safe cart too, and the next one can be ordered", async () => {
    const user = await shopper();
    await user.add(DOSA);
    const before = await user.preview();
    const after = await user.preview({ exclude_allergens: ["soy"] });

    expect(await user.refusedPlace(before.confirmation_id)).toMatchObject({ code: "CART_CHANGED" });
    await user.place(after.confirmation_id);
    expect(await ordersOf(user.id)).toHaveLength(1);
  });

  test("is added to the earlier ones, and doesn't stop a safe cart", async () => {
    const user = await shopper();
    await user.add(DOSA, { exclude_allergens: ["soy"] });

    expect(await user.preview({ exclude_allergens: ["peanuts"] })).toMatchObject({ exclusions: ["peanut", "soy"] });
    expect(await user.preview()).toMatchObject({ exclusions: ["peanut", "soy"] });
    expect(await user.refusedAdd(PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });
  });

  test("is kept for the next dish when the cart is still empty", async () => {
    const user = await shopper();
    expect(await user.refusedPreview({ exclude_allergens: ["peanuts"] })).toMatchObject({ code: "CART_EMPTY" });
    expect(await user.refusedAdd(PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });
  });

  test("is refused when we don't know it", async () => {
    const user = await shopper();
    await user.add(DOSA);
    expect(await user.refusedPreview({ exclude_allergens: ["kiwi"] })).toMatchObject({ code: "UNKNOWN_ALLERGEN" });
  });
});

test("G-CHAT: placing an order empties the cart and ends its exclusions, and says which", async () => {
  const user = await shopper();
  await user.add(DOSA, { exclude_allergens: ["peanut"] });
  const order = await user.place((await user.preview()).confirmation_id);

  expect(order.warnings).toEqual([expect.stringContaining("peanut")]);
  expect(await user.view()).toEqual({ lines: [], total: 0, exclusions: [], warnings: [] });
  expect((await user.add(PEANUT_RICE)).lines).toHaveLength(1);
});

// The test database runs one transaction at a time, so this doesn't prove the row lock (D41).
test("G-CONF: of ten calls at once with one confirmation, one places the order and the rest are told its id", async () => {
  const user = await shopper();
  await user.add(DOSA);
  const { confirmation_id } = await user.preview();
  const results = await Promise.all(Array.from({ length: 10 }, () => user.tryPlace(confirmation_id)));
  const placed = results.filter((result) => "order_id" in result);
  const refused = results.filter((result) => "error" in result);

  expect(placed).toHaveLength(1);
  const { order_id } = placed[0]!;
  expect(refused).toHaveLength(9);
  for (const { error } of refused) expect(error).toMatchObject({ code: "CONFIRMATION_USED", details: { order_id } });
  expect((await ordersOf(user.id)).map((order) => order.id)).toEqual([order_id]);
  expect((await user.view()).lines).toEqual([]);
});

test("refused previews and orders are in the audit log, and the cart is left as it was", async () => {
  const user = await shopper({ budget: 100 });
  await user.refusedPreview();
  await user.add(DOSA);
  await user.refusedPlace("cf_made_up");
  await user.refusedPlace((await user.preview()).confirmation_id);
  const rows = await api.db.select().from(auditLog).where(eq(auditLog.user_id, user.id));

  expect(rows.map((row) => [row.action, row.decision, row.reason.split(":")[0]])).toEqual([
    ["preview_order", "blocked", "CART_EMPTY"],
    ["place_order", "blocked", "CONFIRMATION_INVALID"],
    ["place_order", "blocked", "ACKNOWLEDGEMENT_REQUIRED"],
  ]);
  expect((await user.view()).lines).toHaveLength(1);
});

test("deleting a user deletes their previews and orders", async () => {
  const user = await shopper();
  await user.add(DOSA);
  await user.place((await user.preview()).confirmation_id);
  await api.db.delete(users).where(eq(users.id, user.id));

  expect(await ordersOf(user.id)).toEqual([]);
});
