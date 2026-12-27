// How a group order looks in its host's history: by person, so that a guest's dish isn't taken for the host's own.
import { peopleOf, userForToken } from "@twiggy/core";
import { eq, users } from "@twiggy/db";
import { afterAll, describe, expect, test } from "vitest";
import { addedAgain, dishLine, type Person } from "../../web/lib/people.ts";
import { startApi } from "./testing.ts";

const api = await startApi();
afterAll(() => api.stop());
api.clock.now = new Date("2026-12-22T12:00:00+05:30");

// All from R001 in Bengaluru.
const DOSA = "D0001"; // ₹343
const IDLI = "D0005"; // ₹286
const CHICKEN = "D0002";

async function person(name: string | null, diet = "nonveg") {
  const token = await api.evalToken({ budget: 5000, diet });
  const { id } = (await userForToken(api.db, api.clock.now, token))!;
  await api.db.update(users).set({ name }).where(eq(users.id, id));
  const ok = async <T>(method: string, path: string, body?: object) => {
    const res = await api.send(method, path, { bearer: token, body });
    const text = await res.text();
    expect(res.ok, text).toBe(true);
    return JSON.parse(text) as T;
  };
  return { id, token, ok };
}
type Someone = Awaited<ReturnType<typeof person>>;
type Listed = { order_id: string; total: number; lines: { dish_id: string; quantity: number }[]; people?: Person[] };

/** The host starts a group, everyone adds their dishes in turn, and the host orders. */
async function groupOrder(host: Someone, had: [Someone, Record<string, number>][]) {
  const { group_id } = await host.ok<{ group_id: string }>("POST", "/api/groups", { restaurant_id: "R001" });
  for (const [who, dishes] of had) {
    api.clock.now = new Date(api.clock.now.getTime() + 1000);
    await who.ok("POST", `/api/groups/${group_id}/join`);
    for (const [dish_id, quantity] of Object.entries(dishes)) await who.ok("POST", `/api/groups/${group_id}/items`, { dish_id, quantity });
  }
  const { confirmation_id, total } = await host.ok<{ confirmation_id: string; total: number }>("POST", `/api/groups/${group_id}/preview`);
  return (await host.ok<{ order_id: string }>("POST", `/api/groups/${group_id}/order`, { confirmation_id, acknowledge_total: total })).order_id;
}
const listed = async (who: Someone) => (await who.ok<{ orders: Listed[] }>("GET", "/api/orders")).orders[0]!;
const short = (people: Person[] | undefined) => people?.map(({ name, is_you, lines }) => [name, is_you, Object.fromEntries(lines.map(({ dish_id, quantity }) => [dish_id, quantity]))]);

describe("a group order by person", () => {
  test("a guest's chicken is the guest's, not the vegetarian host's, in the list and on the order's page", async () => {
    const [host, ravi, nameless, guest, idle] = [await person("Asha", "veg"), await person("Ravi"), await person(null), await person("Guest"), await person("Idle")];
    const order_id = await groupOrder(host, [[ravi, { [CHICKEN]: 1, [DOSA]: 2 }], [host, { [DOSA]: 1 }], [nameless, { [IDLI]: 1 }], [guest, { [IDLI]: 1 }], [idle, {}]]);

    const order = await listed(host);
    expect(short(order.people)).toEqual([
      ["Asha", true, { [DOSA]: 1 }], // first, though Ravi was the first to add something
      ["Ravi", false, { [DOSA]: 2, [CHICKEN]: 1 }],
      ["Guest 1", false, { [IDLI]: 1 }],
      ["Guest 2", false, { [IDLI]: 1 }],
    ]);
    expect(order.people!.reduce((sum, { subtotal }) => sum + subtotal, 0)).toBe(order.total);
    expect(dishLine(order.people!)).toMatch(/^Your dishes: 1 × [^,]+ \+ 5 from guests$/);
    expect(await host.ok("GET", `/api/orders/${order_id}/people`)).toEqual({ people: order.people });
  });

  test("the dishes of a guest whose account is gone stay a guest's", async () => {
    const [host, friend] = [await person("Asha", "veg"), await person("Ravi")];
    await groupOrder(host, [[host, { [DOSA]: 1 }], [friend, { [CHICKEN]: 1, [DOSA]: 1 }]]);
    await api.db.delete(users).where(eq(users.id, friend.id));
    expect(short((await listed(host)).people)).toEqual([["Asha", true, { [DOSA]: 1 }], ["Guest 1", false, { [DOSA]: 1, [CHICKEN]: 1 }]]);
  });

  test("a host who only pays has no dishes of their own", async () => {
    const [host, friend] = [await person("Asha"), await person("Ravi")];
    await groupOrder(host, [[friend, { [CHICKEN]: 2 }]]);
    const { people } = await listed(host);
    expect(short(people)).toEqual([["Asha", true, {}], ["Ravi", false, { [CHICKEN]: 2 }]]);
    expect(dishLine(people!)).toBe("2 dishes from guests");
  });

  test("an order without guests, from a group or not, looks as before, and the tools say nothing about people", async () => {
    const [host, friend] = [await person("Asha"), await person("Ravi")];
    const alone = await groupOrder(host, [[host, { [DOSA]: 1 }]]);
    expect(await listed(host)).not.toHaveProperty("people");
    expect(await host.ok("GET", `/api/orders/${alone}/people`)).toEqual({});
    const shared = await groupOrder(host, [[friend, { [CHICKEN]: 1 }]]);
    expect(await host.ok("GET", `/api/orders/${shared}`)).not.toHaveProperty("people");
  });

  test("G-ISO: a guest can't look the order up", async () => {
    const [host, friend] = [await person("Asha"), await person("Ravi")];
    const order_id = await groupOrder(host, [[friend, { [CHICKEN]: 1 }]]);
    expect((await api.send("GET", `/api/orders/${order_id}/people`, { bearer: friend.token })).status).toBe(404);
  });

  test("each dish has the price it was ordered at", () => {
    const people = peopleOf([{ dish_id: DOSA, name: "Dosa", quantity: 3, price: 100 }], [
      { name: "Asha", is_host: true, took: [{ dish_id: DOSA, quantity: 1 }] },
      { name: "Ravi", is_host: false, took: [{ dish_id: DOSA, quantity: 2 }] },
    ]);
    expect(people?.map(({ subtotal }) => subtotal)).toEqual([100, 200]);
  });
});

test("\"Order again\" says whose dishes went in", () => {
  const line = (dish_id: string, quantity: number) => ({ dish_id, name: dish_id, quantity, price: 1, line_total: quantity });
  const people: Person[] = [
    { name: "Asha", is_you: true, lines: [line(DOSA, 1)], subtotal: 1 },
    { name: "Ravi", is_you: false, lines: [line(CHICKEN, 1), line(DOSA, 2)], subtotal: 3 },
  ];
  expect(addedAgain([people[0]!, { ...people[1]!, lines: [line(CHICKEN, 1)] }], [line(DOSA, 1)])).toBe("Added your dishes from the group order.");
  expect(addedAgain(people, [line(DOSA, 3)])).toBe("Added your dishes from the group order, and 2 dishes of your guests.");
  expect(addedAgain(people, [line(CHICKEN, 1)])).toBe("Added 1 dish of your guests from the group order.");
  expect(addedAgain(people, [])).toBeUndefined();
});
