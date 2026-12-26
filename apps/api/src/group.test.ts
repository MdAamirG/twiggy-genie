import { and, auditLog, eq, orderItems, users } from "@twiggy/db";
import { userForToken } from "@twiggy/core";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());
const START = new Date("2026-12-22T12:00:00+05:30");
beforeEach(() => {
  api.clock.now = START;
});
const wait = (minutes: number) => (api.clock.now = new Date(api.clock.now.getTime() + minutes * 60_000));

type Line = { member_id: string; added_by: string; is_yours: boolean; dish_id: string; quantity: number; blocked_reason?: string };
type Group = {
  group_id: string;
  status: string;
  joined: boolean;
  is_host: boolean;
  members: { member_id: string; is_you: boolean; is_host: boolean }[];
  lines: Line[];
  total: number;
  order?: { order_id?: string; expected_delivery_at: string };
};
type Preview = { confirmation_id: string; total: number; needs_acknowledgement: boolean; address: string; lines: { dish_id: string; quantity: number }[] };
type Failure = { error: { code: string; message: string } };

// All from R001 in Bengaluru.
const DOSA = "D0001"; // ₹343, has onion, so not Jain
const IDLI = "D0005"; // ₹286, without allergens
const UPMA = "D0003"; // gluten and tree nuts
const PEANUT_RICE = "D0010";
const CHICKEN = "D0002";
const ELSEWHERE = "D0152"; // from R007

async function person(profile: object = {}) {
  const token = await api.evalToken({ budget: 1500, ...profile });
  const { id } = (await userForToken(api.db, api.clock.now, token))!;
  const call = (method: string, path: string, body?: object) => api.send(method, path, { bearer: token, body });
  const ok = async <T = Group>(method: string, path: string, body?: object) => {
    const res = await call(method, path, body);
    const text = await res.text();
    expect(res.ok, text).toBe(true);
    return JSON.parse(text) as T;
  };
  const refused = async (method: string, path: string, body?: object) => {
    const res = await call(method, path, body);
    expect(res.ok).toBe(false);
    return ((await res.json()) as Failure).error;
  };
  return {
    ...{ id, token, ok, refused },
    start: () => ok("POST", "/api/groups", { restaurant_id: "R001" }),
    see: (group: string) => ok("GET", `/api/groups/${group}`),
    join: (group: string) => ok("POST", `/api/groups/${group}/join`),
    add: (group: string, dish_id: string, quantity = 1) => ok("POST", `/api/groups/${group}/items`, { dish_id, quantity }),
    refusedAdd: (group: string, dish_id: string, more: object = {}) => refused("POST", `/api/groups/${group}/items`, { dish_id, quantity: 1, ...more }),
    preview: (group: string, body = {}) => ok<Preview>("POST", `/api/groups/${group}/preview`, body),
    refusedPreview: (group: string) => refused("POST", `/api/groups/${group}/preview`),
    place: (group: string, body: object) => ok<{ order_id: string; total: number; address: string }>("POST", `/api/groups/${group}/order`, body),
    refusedPlace: (group: string, body: object) => refused("POST", `/api/groups/${group}/order`, body),
    set: (change: Partial<typeof users.$inferInsert>) => api.db.update(users).set(change).where(eq(users.id, id)),
  };
}

/** A host and a friend who has joined. */
async function party(hosting: object = {}, visiting: object = {}) {
  const [host, friend] = await Promise.all([person(hosting), person(visiting)]);
  const { group_id } = await host.start();
  await friend.join(group_id);
  return { host, friend, id: group_id };
}

describe("G-GROUP: each item is checked against the person who adds it (D17)", () => {
  test("a friend's peanuts are fine for them, though the host is allergic", async () => {
    const { host, friend, id } = await party({ allergens: ["peanut"] });
    await friend.add(id, PEANUT_RICE);
    expect(await host.refusedAdd(id, PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });
    const { lines } = await host.see(id);
    expect(lines).toEqual([expect.objectContaining({ dish_id: PEANUT_RICE, is_yours: false })]);
    expect(lines[0]).not.toHaveProperty("blocked_reason");
    const { confirmation_id } = await host.preview(id);
    await host.place(id, { confirmation_id });
  });

  test("the host's freedom doesn't help a friend with an allergy or a diet, and the refusal is logged under the friend", async () => {
    const { host, friend, id } = await party({}, { diet: "jain", allergens: ["tree_nut"] });
    await host.add(id, UPMA);
    await host.add(id, CHICKEN);
    expect(await friend.refusedAdd(id, UPMA)).toMatchObject({ code: "ALLERGEN_BLOCKED" });
    expect(await friend.refusedAdd(id, CHICKEN)).toMatchObject({ code: "DIET_BLOCKED" });
    expect(await friend.refusedAdd(id, DOSA)).toMatchObject({ code: "DIET_BLOCKED" });
    await friend.add(id, IDLI);
    const log = await api.db.select().from(auditLog).where(and(eq(auditLog.user_id, friend.id), eq(auditLog.action, "group_item")));
    expect(log).toHaveLength(3);
  });

  test("an allergy said to Genie counts here too", async () => {
    const { friend, id } = await party();
    await friend.ok("POST", "/api/cart/items", { dish_id: DOSA, exclude_allergens: ["peanut"] });
    expect(await friend.refusedAdd(id, PEANUT_RICE)).toMatchObject({ code: "ALLERGEN_BLOCKED" });
  });

  test("an allergy that a friend saves later blocks the preview and the order, and only they see why", async () => {
    const { host, friend, id } = await party();
    await friend.add(id, UPMA);
    const { confirmation_id } = await host.preview(id);
    await friend.set({ allergens: ["tree_nut"] });
    for (const error of [await host.refusedPlace(id, { confirmation_id }), await host.refusedPreview(id)]) {
      expect(error.code).toBe("CART_BLOCKED");
      expect(error.message).not.toMatch(/nut/i);
    }
    expect((await host.see(id)).lines[0]!.blocked_reason).not.toMatch(/nut/i);
    expect((await friend.see(id)).lines[0]!.blocked_reason).toMatch(/tree nut/);
    // The host may take it out, and go on.
    const [line] = (await host.see(id)).lines;
    await host.add(id, IDLI);
    await host.ok("POST", `/api/groups/${id}/items`, { dish_id: UPMA, quantity: 0, member_id: line!.member_id });
    expect((await host.preview(id)).lines).toEqual([expect.objectContaining({ dish_id: IDLI })]);
  });
});

describe("only the host orders, with the consent rules of a normal order", () => {
  test("a friend and a stranger can neither preview nor place, not even with the host's confirmation", async () => {
    const { host, friend, id } = await party();
    await friend.add(id, DOSA);
    const { confirmation_id } = await host.preview(id);
    for (const other of [friend, await person()]) {
      expect(await other.refusedPreview(id)).toMatchObject({ code: "NOT_THE_HOST" });
      expect(await other.refusedPlace(id, { confirmation_id })).toMatchObject({ code: "NOT_THE_HOST" });
      expect(await other.refused("POST", "/api/orders", { confirmation_id })).toMatchObject({ code: "CONFIRMATION_INVALID" });
    }
  });

  test("there is no order without a confirmation, and each works once", async () => {
    const { host, id } = await party();
    await host.add(id, DOSA);
    expect(await host.refusedPlace(id, { confirmation_id: "cf_made_up" })).toMatchObject({ code: "CONFIRMATION_INVALID" });
    expect(await host.refusedPlace(id, {})).toMatchObject({ code: "VALIDATION_ERROR" });
    const { confirmation_id } = await host.preview(id);
    const results = await Promise.all([1, 2, 3].map(async () => api.send("POST", `/api/groups/${id}/order`, { bearer: host.token, body: { confirmation_id } })));
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    expect(await host.refusedPlace(id, { confirmation_id })).toMatchObject({ code: "CONFIRMATION_USED" });
  });

  test("a confirmation is for one basket: the group's, another group's or the host's own cart", async () => {
    const { host, id } = await party();
    await host.add(id, DOSA);
    await host.ok("POST", "/api/cart/items", { dish_id: DOSA });
    const other = (await host.start()).group_id;
    await host.add(other, DOSA);
    const own = (await host.ok<Preview>("POST", "/api/orders/preview")).confirmation_id;
    const group = (await host.preview(id)).confirmation_id;
    expect(await host.refusedPlace(id, { confirmation_id: own })).toMatchObject({ code: "CONFIRMATION_INVALID" });
    expect(await host.refusedPlace(other, { confirmation_id: group })).toMatchObject({ code: "CONFIRMATION_INVALID" });
    expect(await host.refused("POST", "/api/orders", { confirmation_id: group })).toMatchObject({ code: "CONFIRMATION_INVALID" });
    // Neither order voids or empties the other.
    await host.ok("POST", "/api/orders", { confirmation_id: own });
    await host.place(id, { confirmation_id: group });
  });

  test("it expires, and anything a friend changes after the preview voids it", async () => {
    const { host, friend, id } = await party();
    await friend.add(id, DOSA);
    const first = await host.preview(id);
    await friend.add(id, DOSA, 2);
    expect(await host.refusedPlace(id, { confirmation_id: first.confirmation_id })).toMatchObject({ code: "CART_CHANGED" });
    // The same food for someone else is another order, because it was checked for someone else.
    await friend.add(id, DOSA, 1);
    const second = await host.preview(id);
    await friend.add(id, DOSA, 0);
    await host.add(id, DOSA, 1);
    expect(await host.refusedPlace(id, { confirmation_id: second.confirmation_id })).toMatchObject({ code: "CART_CHANGED" });
    const third = await host.preview(id);
    wait(6);
    expect(await host.refusedPlace(id, { confirmation_id: third.confirmation_id })).toMatchObject({ code: "CONFIRMATION_EXPIRED" });
  });

  test("above ₹2,000, or the host's budget, the exact total must be agreed to", async () => {
    const { host, friend, id } = await party({ budget: 5000 }, { budget: 100 });
    await friend.add(id, DOSA, 6); // ₹2,058
    const big = await host.preview(id);
    expect(big).toMatchObject({ total: 2058, needs_acknowledgement: true });
    expect(await host.refusedPlace(id, { confirmation_id: big.confirmation_id })).toMatchObject({ code: "ACKNOWLEDGEMENT_REQUIRED" });
    expect(await host.refusedPlace(id, { confirmation_id: big.confirmation_id, acknowledge_total: 2000 })).toMatchObject({ code: "ACKNOWLEDGEMENT_REQUIRED" });
    await friend.add(id, DOSA, 2); // ₹686
    expect((await host.preview(id)).needs_acknowledgement).toBe(false); // the friend's budget isn't the host's
    await host.set({ default_budget: 600 });
    const { confirmation_id, total, needs_acknowledgement } = await host.preview(id);
    expect(needs_acknowledgement).toBe(true);
    await host.place(id, { confirmation_id, acknowledge_total: total });
  });
});

describe("the link", () => {
  test("shows a stranger whose order it is, and nothing about who is in it or what they eat, until they join", async () => {
    const { host, friend, id } = await party();
    await friend.add(id, DOSA);
    const stranger = await person();
    expect(await stranger.see(id)).toMatchObject({ joined: false, is_host: false, members: [], lines: [], total: 0 });
    expect(await stranger.refusedAdd(id, DOSA)).toMatchObject({ code: "NOT_JOINED" });
    await stranger.join(id);
    await stranger.join(id); // twice is once
    expect((await host.see(id)).members).toHaveLength(3);
    expect((await api.app.request(`/api/groups/${id}`)).status).toBe(401);
    expect(await host.refused("GET", "/api/groups/made-up")).toMatchObject({ code: "GROUP_NOT_FOUND" });
  });

  test("never shows a friend the host's address, or anyone the diet and allergies of others", async () => {
    const { host, friend, id } = await party({ allergens: ["shellfish"], budget: 987654 }, { allergens: ["soy"] });
    await friend.add(id, DOSA);
    const { confirmation_id } = await host.preview(id);
    await host.place(id, { confirmation_id });
    const seen = JSON.stringify([await friend.see(id), await host.see(id)]);
    expect(seen).not.toMatch(/Test address|shellfish|soy|987654/);
    expect((await friend.see(id)).order).toEqual({ expected_delivery_at: expect.any(String) as string });
    expect((await host.see(id)).order!.order_id).toMatch(/^ord_/);
  });

  test("closes after two hours", async () => {
    const { host, friend, id } = await party();
    await host.add(id, DOSA);
    wait(119);
    const { confirmation_id } = await host.preview(id);
    wait(1);
    expect((await friend.see(id)).status).toBe("expired");
    expect(await friend.refusedAdd(id, DOSA)).toMatchObject({ code: "GROUP_CLOSED" });
    expect(await (await person()).refused("POST", `/api/groups/${id}/join`)).toMatchObject({ code: "GROUP_CLOSED" });
    expect(await host.refusedPreview(id)).toMatchObject({ code: "GROUP_CLOSED" });
    expect(await host.refusedPlace(id, { confirmation_id })).toMatchObject({ code: "GROUP_CLOSED" });
  });

  test("closes with the order, also when that is cancelled", async () => {
    const { host, friend, id } = await party();
    await host.add(id, DOSA);
    const { confirmation_id } = await host.preview(id);
    const { order_id } = await host.place(id, { confirmation_id });
    await host.ok("POST", `/api/orders/${order_id}/cancel`);
    expect((await friend.see(id)).status).toBe("ordered");
    expect(await friend.refusedAdd(id, DOSA)).toMatchObject({ code: "GROUP_CLOSED" });
    expect(await host.refusedPreview(id)).toMatchObject({ code: "GROUP_CLOSED" });
  });
});

describe("the food", () => {
  test("everyone sees who added what, and one dish from two people is one line of the order", async () => {
    const { host, friend, id } = await party();
    await host.add(id, DOSA);
    const { lines, total } = await friend.add(id, DOSA, 2);
    // Both joined at the same moment, so either may come first.
    expect(lines.map(({ dish_id, quantity, is_yours }) => ({ dish_id, quantity, is_yours })).sort((x, y) => x.quantity - y.quantity)).toEqual([
      { dish_id: DOSA, quantity: 1, is_yours: false },
      { dish_id: DOSA, quantity: 2, is_yours: true },
    ]);
    expect(total).toBe(1029);
    const preview = await host.preview(id);
    expect(preview).toMatchObject({ total: 1029, address: "Test address, Bengaluru", lines: [{ dish_id: DOSA, quantity: 3 }] });
    const { order_id } = await host.place(id, { confirmation_id: preview.confirmation_id });
    expect(await api.db.select().from(orderItems).where(eq(orderItems.order_id, order_id))).toEqual([expect.objectContaining({ dish_id: DOSA, quantity: 3 })]);
  });

  test("only from the host's restaurant, at most 20 of a dish each", async () => {
    const { friend, id } = await party();
    expect(await friend.refusedAdd(id, ELSEWHERE)).toMatchObject({ code: "DIFFERENT_RESTAURANT" });
    expect(await friend.refusedAdd(id, "D9999")).toMatchObject({ code: "DISH_NOT_FOUND" });
    for (const quantity of [21, -1]) expect(await friend.refusedAdd(id, DOSA, { quantity })).toMatchObject({ code: "INVALID_QUANTITY" });
  });

  test("a friend changes only their own lines, and the host may only remove those of others", async () => {
    const { host, friend, id } = await party();
    await host.add(id, DOSA);
    const { lines } = await friend.add(id, IDLI);
    const [hosts, friends] = [lines.find((line) => !line.is_yours)!, lines.find((line) => line.is_yours)!];
    expect(await friend.refusedAdd(id, DOSA, { quantity: 0, member_id: hosts.member_id })).toMatchObject({ code: "NOT_THE_HOST" });
    expect(await host.refusedAdd(id, IDLI, { quantity: 5, member_id: friends.member_id })).toMatchObject({ code: "VALIDATION_ERROR" });
    await host.ok("POST", `/api/groups/${id}/items`, { dish_id: IDLI, quantity: 0, member_id: friends.member_id });
    expect((await host.see(id)).lines).toHaveLength(1);
  });

  test("the host's own cart and usual stay as they are", async () => {
    const { host } = await party();
    await host.ok("POST", "/api/cart/items", { dish_id: IDLI });
    for (let n = 0; n < 2; n++) {
      const { group_id } = await host.start();
      await host.add(group_id, DOSA);
      const { confirmation_id } = await host.preview(group_id);
      await host.place(group_id, { confirmation_id });
    }
    expect(await host.ok<{ lines: object[] }>("GET", "/api/cart")).toMatchObject({ lines: [{ dish_id: IDLI, quantity: 1 }] });
    expect(await host.ok<object>("GET", "/api/usual")).toEqual({});
  });
});
