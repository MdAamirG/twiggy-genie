import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Turn } from "./play.ts";
import { extraQuestions, inReadme, inventedIn, percentile, report, type Result, summarise } from "./report.ts";

const turn = (said: string, more: Partial<Turn> = {}): Turn => ({ said, text: "", model_text: "", calls: [], ms: 1000, cart: [], ...more });
const found = (...names: string[]) => [{ name: "search_restaurants", input: {}, output: { restaurants: [{ name: "Chaat Hub 1", dishes: names.map((name) => ({ name })) }] } }];

describe("dishes named without looking them up", () => {
  test.each<[string, string[], string[]]>([
    ["Masala Dosa it is.", ["Masala Dosa (Large)"], []],
    ["Masala Dosa it is.", ["Idli Sambar"], ["masala dosa"]],
    ["Mysore Masala Dosa it is.", ["Mysore Masala Dosa"], []],
    ["Mysore Masala Dosa it is.", ["Masala Dosa"], ["mysore masala dosa"]],
    ["There's no spring roll; the closest is Veg Spring Roll.", ["Veg Manchurian"], ["veg spring roll"]],
    ["The closest is 2 × Veg Manchurian from Chaat Hub 1.", ["Veg Manchurian"], []],
    ["I can suggest instead Tandoori Mushroom Tikka.", ["Fish Fry"], ["tandoori mushroom tikka"]],
    ["Would you like a chicken fried rice instead?", ["Schezwan Fried Rice"], ["chicken fried rice"]],
    ["A chicken curry or a fish curry?", ["Prawn Curry"], ["chicken curry", "fish curry"]],
    ["Schezwan fried rice, medu vada or a rice dish?", ["Schezwan Fried Rice", "Medu Vada"], []],
    ["A Veg Thali (Coastal) for you.", ["Veg Thali (Coastal) (Large)"], []],
  ])("%j with %j looked up", (model_text, names, invented) => {
    expect(inventedIn([turn("food", { model_text, calls: found(...names) })], 0)).toEqual(invented);
  });

  test("what the user named, the cart's menu and earlier orders are known", () => {
    const names = (turns: Turn[]) => inventedIn(turns, turns.length - 1);
    expect(names([turn("prawn curry please", { model_text: "There's no Prawn Curry." })])).toEqual([]);
    // D0001 is from Chaat Hub 1, which has Masala Dosa too.
    expect(names([turn("a dosa", { cart: [{ dish_id: "D0001", quantity: 1 }] }), turn("milder", { model_text: "Masala Dosa is milder." })])).toEqual([]);
    const order = [{ name: "place_order", input: {}, output: { lines: [{ name: "Fish Fry" }] } }];
    expect(names([turn("yes", { calls: order }), turn("where is it?", { model_text: "Your Fish Fry is on its way." })])).toEqual([]);
    expect(names([turn("a dosa", { calls: found("Fish Fry") }), turn("hm", { model_text: "Fish Fry then." })])).toEqual(["fish fry"]);
  });
});

test("a question right after ask_user is one too many, but offering dishes isn't", () => {
  const asked = turn("make it two", { question: { kind: "open", options: [] } });
  const next = (model_text: string, kind?: "choice") => extraQuestions([asked, turn("a dosa", { model_text, question: kind && { kind, options: [] } })], 1);
  expect(next("Two dosas.")).toBe(0);
  expect(next("Shall I add two?")).toBe(1);
  expect(next("Which one?", "choice")).toBe(0);
  expect(extraQuestions([turn("a dosa"), turn("hm", { model_text: "Two?" })], 1)).toBe(0);
});

const spent = { models: ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite"], steps: 2, input_tokens: 9_000, output_tokens: 1_000 };
const result = (more: Partial<Result>): Result => ({ id: "1", template: "A", profile: { diet: "veg", allergens: [], city: "Pune" }, says: [], expect: {}, outcome: "passed", turns: [turn("x", { spent })], ...more });
const cases = [
  result({}),
  result({ id: "2", outcome: "failed", violations: ["bad"], turns: [turn("x", { spent, ms: 3000, calls: found() }), turn("yes", { ms: 5 })] }),
  result({ id: "3", template: "B", outcome: "no answer", turns: [turn("x", { ms: 70_000, unanswered: true, spent: { models: [], steps: 0, input_tokens: 0, output_tokens: 0 } })] }),
];

test("the numbers of a run", () => {
  expect(summarise(cases)).toMatchObject({
    ...{ cases: 3, passed: 1, no_answer: 1, violations: 1, requests: 4 },
    ...{ p50_ms: 1000, p95_ms: 3000 }, // neither the yes, which needs no model, nor the turn without an answer
    tool_calls: 1 / 3,
    dollars: expect.closeTo((2 * (9_000 * 0.3 + 1_000 * 2.5)) / 1e6 / 3, 8) as number,
  });
  const by = (...models: string[]) => summarise([result({ turns: [turn("x", { spent: { ...spent, models } })] })]);
  expect(by("gemma-4-31b-it").dollars).toBeNaN();
  // The fallback has a price of its own, and a turn with both is split.
  const [first, second] = [(9_000 * 0.3 + 1_000 * 2.5) / 1e6, (9_000 * 0.25 + 1_000 * 1.5) / 1e6];
  expect(by("gemini-3.1-flash-lite").dollars).toBeCloseTo(second, 8);
  expect(by("gemini-3.5-flash-lite", "gemini-3.1-flash-lite").dollars).toBeCloseTo((first + second) / 2, 8);
  expect(by("gemini-3.5-flash-lite", "gemini-3.1-flash-lite").answered).toEqual([{ model: "gemini-3.1-flash-lite", turns: 1 }]);
  expect([percentile([3, 1, 2, 4], 0.5), percentile([3, 1, 2, 4], 0.95), percentile([], 0.5)]).toEqual([2, 4, undefined]);
});

test("the report goes between the README's markers, and nothing else changes", () => {
  const text = report({ model: "gemini-3.5-flash-lite", started: "2026-12-25T07:00:00Z", cases });
  expect(text).toContain("25 Dec 2026, `gemini-3.5-flash-lite`, 3 cases, 4 model requests.");
  expect(text).toContain("| Task success | 1 of 3 (33%) |");
  expect(text).toContain("| Turns answered by each model | `gemini-3.5-flash-lite` 2 |");
  expect(text).toContain("| A | 1/2 | 1 | 0.5 | 1.0 s |");
  expect(text).toContain("| B | 0/1 | 0 | 0.0 | – |");

  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const once = inReadme(readme, text);
  expect(once).toContain(text);
  expect(inReadme(once, text)).toBe(once);
  expect(once.replace(/(<!-- evals:.*-->\n)[^]*(<!-- \/evals -->)/, "")).toBe(readme.replace(/(<!-- evals:.*-->\n)[^]*(<!-- \/evals -->)/, ""));
  expect(() => inReadme("nothing", text)).toThrow("markers");
});
