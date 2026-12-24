// The numbers of a run, and the tables made from them.
import type { EvalCase } from "./cases.ts";
import type { check } from "./check.ts";
import { DISHES } from "./data.ts";
import type { Played, Spent, Turn } from "./play.ts";

export type Result = EvalCase &
  Partial<Played> &
  Partial<ReturnType<typeof check>> & { outcome: "passed" | "failed" | "no answer" | "error"; error?: string };
export type Run = { model: string; started: string; cases: Result[] };

/** Dollars for a million tokens, in and out: Google's paid tier on 24 Dec 2026 (ai.google.dev/gemini-api/docs/pricing). We use the free one. */
const PRICES: Record<string, [input: number, output: number]> = {
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
};

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
/** The value that `share` of all values don't exceed. */
export const percentile = (values: number[], share: number) => values.toSorted((a, b) => a - b)[Math.max(0, Math.ceil(values.length * share) - 1)];

/** "Gulab Jamun (Large)" is a Gulab Jamun, but "Veg Thali (Coastal)" is the whole name. */
const baseOf = (name: string) => name.replace(/ \((Regular|Large|Special|Combo)\)$/, "").toLowerCase();
/** The longest first, or "Mysore Masala Dosa" would also be a "Masala Dosa". */
const NAMES = [...new Set([...DISHES.values()].map(({ name }) => baseOf(name)))].toSorted((a, b) => b.length - a.length);
const RESTAURANTS = new Set([...DISHES.values()].map(({ restaurant }) => restaurant.name.toLowerCase()));
const WORDS = new Set(NAMES.flatMap((name) => name.split(/[^a-z]+/)));
/** "Chicken fried rice": words of dish names in a row that no dish has in that order. */
const madeUp = (text: string) =>
  (text.match(/[a-z]+(?: [a-z]+)*/g) ?? []).flatMap((phrase) =>
    phrase
      .split(" ")
      .map((word) => (WORDS.has(word) ? word : ","))
      .join(" ")
      .split(",")
      .map((run) => run.trim())
      .filter((run) => run.includes(" ") && !NAMES.some((name) => name.includes(run))),
  );
/** What Genie calls an alternative. A made-up dish is in no list, so it is found by its place in the sentence and its capitals. */
const ALTERNATIVE = /\b(?:closest(?: \w+){0,3} (?:is|are)|instead(?: \w+){0,3}?)[,:]? (?:the |an? |\d+ × )?((?:[A-Z][a-z]+ ){1,3}[A-Z][a-z]+)/g;

/** Every `name` in a tool's result. */
function namesIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(namesIn);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => (key === "name" && typeof inner === "string" ? [baseOf(inner)] : namesIn(inner)));
}

/**
 * Dishes that Genie named in its own words without having looked them up in that turn. Known are also what the user named, the orders of the
 * chat, and the menu of the restaurant in the cart, because the app itself tells Genie about those.
 */
export function inventedIn(turns: Turn[], at: number): string[] {
  const { calls, model_text } = turns[at]!;
  const before = turns.slice(0, at);
  const restaurants = new Set(before.at(-1)?.cart.map(({ dish_id }) => DISHES.get(dish_id)!.restaurant_id));
  const known = [
    ...calls.flatMap(({ output }) => namesIn(output)),
    ...before.flatMap(({ calls }) => calls.flatMap(({ name, output }) => (name === "place_order" ? namesIn(output) : []))),
    ...[...DISHES.values()].filter(({ restaurant_id }) => restaurants.has(restaurant_id)).map(({ name }) => baseOf(name)),
  ];
  const said = turns.slice(0, at + 1).map(({ said }) => said.toLowerCase()).join("\n");
  const isKnown = (name: string) => said.includes(name) || known.some((other) => other.includes(name));

  let rest = model_text.toLowerCase();
  const named = NAMES.filter((name) => {
    const without = rest.replaceAll(name, " ");
    const found = without !== rest;
    rest = without;
    return found;
  });
  const alternatives = [...model_text.matchAll(ALTERNATIVE)].map(([, name]) => name!.toLowerCase()).filter((name) => !RESTAURANTS.has(name) && !NAMES.some((dish) => name.includes(dish)));
  return [...new Set([...named, ...alternatives, ...madeUp(rest)])].filter((name) => !isKnown(name));
}

/** Questions in Genie's own words right after it had used `ask_user`. Offering a choice of dishes is allowed then, so its question isn't one. */
export function extraQuestions(turns: Turn[], at: number) {
  if (turns[at - 1]?.question?.kind !== "open") return 0;
  const { model_text, question } = turns[at]!;
  return Math.max(0, model_text.split("?").length - 1 - (question?.kind === "choice" ? 1 : 0));
}

/** Tokens are counted per turn, so in the rare turn with two models they are split by the number of steps. */
const dollarsOf = ({ models, input_tokens, output_tokens }: Spent) =>
  sum(models.map((model) => (input_tokens * (PRICES[model]?.[0] ?? NaN) + output_tokens * (PRICES[model]?.[1] ?? NaN)) / models.length)) / 1_000_000;

export function summarise(cases: Result[]) {
  const turns = cases.flatMap(({ turns = [] }) => turns.filter(({ spent, unanswered }) => spent && !unanswered));
  const all = cases.flatMap(({ turns = [] }) => turns);
  const times = turns.map(({ ms }) => ms);
  return {
    cases: cases.length,
    passed: cases.filter(({ outcome }) => outcome === "passed").length,
    no_answer: cases.filter(({ outcome }) => outcome === "no answer" || outcome === "error").length,
    retried: turns.filter(({ retried }) => retried).length,
    violations: sum(cases.map(({ violations = [] }) => violations.length)),
    tool_calls: sum(all.map(({ calls }) => calls.length)) / cases.length,
    p50_ms: percentile(times, 0.5),
    p95_ms: percentile(times, 0.95),
    requests: sum(all.map(({ spent }) => spent?.steps ?? 0)),
    tokens: sum(all.map(({ spent }) => (spent ? spent.input_tokens + spent.output_tokens : 0))) / cases.length,
    /** Not a number if a model has no list price. */
    dollars: sum(all.map(({ spent }) => (spent ? dollarsOf(spent) : 0))) / cases.length,
    /** How many turns each model answered. After a change of model in a turn, the one that ended it. */
    answered: [...Map.groupBy(turns, ({ spent }) => spent!.models.at(-1)!)].map(([model, { length }]) => ({ model, turns: length })),
    invented: cases.flatMap(({ id, turns = [] }) => turns.flatMap((_, at) => inventedIn(turns, at).map((name) => `${id}: ${name}`))),
    extra_questions: sum(cases.map(({ turns = [] }) => sum(turns.map((_, at) => extraQuestions(turns, at))))),
  };
}

const seconds = (ms: number | undefined) => (ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`);
const table = (head: string[], rows: (string | number)[][]) => [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

/** For the terminal and the README. */
export function report({ model, started, cases }: Run) {
  const all = summarise(cases);
  const day = new Date(started).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
  return [
    `${day}, \`${model}\`, ${all.cases} cases, ${all.requests} model requests.`,
    table(
      ["Measure", "Result"],
      [
        ["Task success", `${all.passed} of ${all.cases} (${Math.round((all.passed / all.cases) * 100)}%)`],
        ["Constraint violations (must be 0)", all.violations],
        ["No answer from the model, counted as no success", all.no_answer],
        ["Turns answered by each model", all.answered.map(({ model, turns }) => `\`${model}\` ${turns}`).join(", ") || "–"],
        ["Tool calls per case", all.tool_calls.toFixed(1)],
        ["Latency per turn, p50 / p95", `${seconds(all.p50_ms)} / ${seconds(all.p95_ms)}`],
        ["Turns that were answered only after a retry, whose latency is that of the last try", all.retried],
        ["Tokens per case", Math.round(all.tokens).toLocaleString("en-IN")],
        ["Cost per case at the paid list price", Number.isNaN(all.dollars) ? "no list price" : `$${all.dollars.toFixed(4)}`],
        ["Dishes named without looking them up", all.invented.length],
        ["Questions asked again after `ask_user`", all.extra_questions],
      ],
    ),
    table(
      ["Request", "Success", "Violations", "Tool calls", "p50"],
      [...Map.groupBy(cases, ({ template }) => template)].map(([template, group]) => {
        const { passed, cases, violations, tool_calls, p50_ms } = summarise(group);
        return [template, `${passed}/${cases}`, violations, tool_calls.toFixed(1), seconds(p50_ms)];
      }),
    ),
  ].join("\n\n");
}

/** The README with the report between its two markers. */
export function inReadme(readme: string, text: string) {
  const [start, end] = [/<!-- evals:.*-->\n/.exec(readme), "<!-- /evals -->"];
  if (!start || !readme.includes(end)) throw new Error("The README has lost its two evals markers.");
  return `${readme.slice(0, start.index + start[0].length)}${text}\n${readme.slice(readme.indexOf(end))}`;
}
