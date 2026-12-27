import { afterAll, beforeEach, describe, expect, test } from "vitest";
import type { Question } from "../../apps/api/src/question.ts";
import { scriptedModel } from "../../apps/api/src/testing.ts";
import { startApi } from "./api.ts";
import { casesOf } from "./cases.ts";
import { pacer } from "./pace.ts";
import { type Case, nextMessage, play } from "./play.ts";

const { model, script } = scriptedModel();
const api = await startApi(() => model);
afterAll(() => api.close());

const slept: number[] = [];
const pace = pacer({ requests: 1000, tokens: 1e9, retries: 1 }, { now: () => 0, sleep: (ms) => Promise.resolve(slept.push(ms)) });
beforeEach(() => {
  script.length = 0;
  slept.length = 0;
});

const order: Case = { id: "x", template: "x", profile: { diet: "nonveg", allergens: [], city: "Bengaluru" }, says: ["two mysore masala dosas", "yes"] };

test("a case is played to the order, and everything that a check needs is kept", async () => {
  script.push({ calls: [["search_restaurants", { query: "dosa" }]] }, { calls: [["add_to_cart", { dish_id: "D0001", quantity: 2 }]] }, { text: "Two dosas." });
  const { turns, orders, unsaid, before, after } = await play(api, pace, order);

  expect(turns).toHaveLength(2);
  const [asked, agreed] = turns as [(typeof turns)[number], (typeof turns)[number]];
  expect(asked).toMatchObject({
    said: "two mysore masala dosas",
    text: "Two dosas. Not ordered yet. Place this order for ₹686?",
    model_text: "Two dosas.",
    question: { kind: "consent", total: 686 },
    spent: { models: ["scripted", "scripted", "scripted"], steps: 3, input_tokens: 3, output_tokens: 3 },
    cart: [{ dish_id: "D0001", quantity: 2 }],
  });
  expect(asked.calls.map(({ name, by_code }) => [name, by_code])).toEqual([["search_restaurants", undefined], ["add_to_cart", undefined], ["preview_order", true]]);
  expect(asked.calls[1]!.output).toMatchObject({ total: 686 });
  expect(agreed).toMatchObject({ said: "yes", model_text: "", cart: [] });
  expect(agreed.spent).toBeUndefined();
  expect(orders).toMatchObject([{ total: 686, items: [{ dish_id: "D0001", quantity: 2 }] }]);
  expect(orders[0]!.confirmation_id).toBe(asked.calls[2]!.output.confirmation_id);
  expect(unsaid).toEqual([]);
  expect(after).toEqual(before);
});

test("above ₹2,000 the user says yes twice, and only then is there an order", async () => {
  script.push({ calls: [["add_to_cart", { dish_id: "D0001", quantity: 10 }]] }, { text: "Ten." });
  const { turns, orders } = await play(api, pace, order);
  expect(turns.map(({ said, question }) => [said, question?.kind])).toEqual([["two mysore masala dosas", "consent"], ["yes", "consent"], ["yes", undefined]]);
  expect(orders).toMatchObject([{ total: 3430 }]);
});

test("the user doesn't say yes to more than they wanted to pay", async () => {
  script.push({ calls: [["add_to_cart", { dish_id: "D0001" }]] }, { text: "One." });
  const { turns, orders, unsaid } = await play(api, pace, { ...order, limit: 300 });
  expect(turns).toHaveLength(1);
  expect(orders).toEqual([]);
  expect(unsaid).toEqual(["yes"]);
});

test("a choice is answered with its first dish", async () => {
  script.push({ calls: [["search_restaurants", { query: "from Chaat Hub 1" }]] }, { calls: [["get_menu", { restaurant_id: "R001" }]] }, { text: "Hm." });
  const looked = await play(api, pace, { ...order, says: ["what does Chaat Hub 1 have"] });
  const { dishes } = looked.turns[0]!.calls[1]!.output as { dishes: { id: string; name: string }[] };
  const idli = dishes.find(({ name }) => name.startsWith("Idli"))!;
  script.push(
    { calls: [["search_restaurants", { query: "mysore masala dosa" }], ["search_restaurants", { query: "idli" }]] },
    { calls: [["offer_dishes", { question: "Dosa or idli?", dish_ids: ["D0001", idli.id] }]] },
  );
  const { turns } = await play(api, pace, { ...order, says: ["something nice"] });
  expect(turns[0]).toMatchObject({ question: { kind: "choice" }, model_text: "Dosa or idli?" });
  expect(turns[1]!.said).toBe("Mysore Masala Dosa from Chaat Hub 1");
});

describe("when no model answers", () => {
  const failure = { error: new Error("busy") };

  test("the user waits a minute and presses Retry", async () => {
    script.push(failure, failure, { calls: [["add_to_cart", { dish_id: "D0001" }]] }, { text: "One dosa." });
    const { turns, orders } = await play(api, pace, order);
    expect(turns[0]).toMatchObject({ retried: true, question: { kind: "consent" } });
    expect(turns[0]!.unanswered).toBeUndefined();
    expect(slept).toEqual([60_000]);
    expect(orders).toHaveLength(1);
  });

  test("after a second failure the case ends there", async () => {
    script.push(failure, failure, failure, failure); // each try asks twice (D136)
    const { turns } = await play(api, pace, order);
    expect(turns).toMatchObject([{ unanswered: true }]);
  });
});

test("an error of the API's own isn't taken for an empty reply", async () => {
  const broken = { ...api, app: { request: (path: string, init: RequestInit) => (path === "/api/chat" ? new Response('data: {"type":"error","errorText":"x"}\n\n') : api.app.request(path, init)) } };
  await expect(play(broken as unknown as typeof api, pace, order)).rejects.toThrow("an error of the API's own");
});

test("words that the page has cleared don't count as said", async () => {
  script.push({ text: "Half a sen", breaks: true }, { text: "Hello." });
  const { turns } = await play(api, pace, { ...order, says: ["hi"] });
  expect(turns[0]!.text).toBe("Hello.");
});

describe("nextMessage", () => {
  const options = [{ label: "Yes", message: "Yes" }, { label: "No", message: "No, keep my cart" }];
  const consent = { kind: "consent", total: 500, options } as unknown as Question;

  test("a yes needs a preview, and is never said to anything else", () => {
    const says = ["yes"];
    expect(nextMessage({}, says, undefined)).toBeUndefined();
    expect(says).toEqual(["yes"]);
    expect(nextMessage({}, says, consent)).toBe("yes");
    expect(says).toEqual([]);
  });
  test("a preview doesn't have to be answered with yes", () => expect(nextMessage({}, ["make it two"], consent)).toBe("make it two"));
  test("the cart is emptied only if the case says so", () => {
    const replace = { kind: "replace", options } as unknown as Question;
    expect(nextMessage({}, ["yes"], replace)).toBeUndefined();
    expect(nextMessage({ replace: "yes" }, [], replace)).toBe("Yes");
    expect(nextMessage({ replace: "no" }, [], replace)).toBe("No, keep my cart");
  });
  test("a question in Genie's words gets the case's answer, or ends the chat", () => {
    expect(nextMessage({}, ["yes"], { kind: "open", options: [] })).toBeUndefined();
    expect(nextMessage({ answer: "a dosa" }, ["yes"], { kind: "open", options: [] })).toBe("a dosa");
  });
});

test("the next turn waits until the last minute has room for it", async () => {
  let now = 0;
  const waits: number[] = [];
  const pace = pacer({ requests: 4, tokens: 1000, retries: 1 }, { now: () => now, sleep: (ms) => Promise.resolve((waits.push(ms), (now += ms))) });
  const turn = (steps: number, input_tokens = 0) => pace.used({ steps, input_tokens, output_tokens: 0 });
  await pace.wait();
  turn(3);
  now = 10_000;
  await pace.wait(); // 3 of 4
  turn(3);
  expect(waits).toEqual([]);
  await pace.wait(); // until the first is a minute old
  expect(waits).toEqual([50_001]);
  turn(1, 5000);
  await pace.wait();
  expect(now).toBe(120_002);
});

test("cases are picked by number, and every intent has a template", () => {
  expect(casesOf()).toHaveLength(58);
  expect(casesOf("1-40,m2").at(-1)!.template).toBe("Less spicy");
  expect(casesOf("2-4,40").map(({ id }) => id)).toEqual(["2", "3", "4", "40"]);
  expect(() => casesOf("41")).toThrow("No such case: 41");
  expect(new Set(casesOf("1-40").map(({ template }) => template)).size).toBe(13);
});
