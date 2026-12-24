// Usage: pnpm evals [--only 1-7,12,m3] [--full]
// Plays the cases against Genie and saves every chat in evals/runs. --full uses the live link's model and its quota for the day;
// without it, the model is LLM_MODEL from .env, which must be another one (D93, D114).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { modelsFrom, withFallback } from "../../apps/api/src/models.ts";
import { startApi } from "./api.ts";
import { type EvalCase, casesOf } from "./cases.ts";
import { check } from "./check.ts";
import { pacer } from "./pace.ts";
import { play, type Played } from "./play.ts";

const LIVE = "gemini-3.5-flash-lite";
const { values: options } = parseArgs({ options: { only: { type: "string" }, full: { type: "boolean" } } });

const name = options.full ? LIVE : process.env.LLM_MODEL;
if (!name || (!options.full && /flash-lite/.test(name))) {
  console.error("Set LLM_MODEL to a model that the live link doesn't use, such as gemma-4-31b-it, or pass --full to use the live link's quota.");
  process.exit(1);
}
// One model alone, so that the results are about it, and the live link keeps its other two while this runs.
const models = modelsFrom({ ...process.env, LLM_MODEL: name, LLM_FALLBACK_MODEL: "", OPENROUTER_MODEL: "" });
const cases = casesOf(options.only);
console.log(`${cases.length} cases on ${name}`);

const api = await startApi(withFallback(models));
// Google allows a Gemini model 15 requests a minute, and Gemma 16,000 tokens, which is about one turn (D35).
const pace = pacer(name.startsWith("gemma") ? { requests: 8, tokens: 1000 } : { requests: 8, tokens: 200_000 });

const runs = join(import.meta.dirname, "../runs");
mkdirSync(runs, { recursive: true });
const started = new Date();
const file = join(runs, `${started.toISOString().slice(0, 19).replaceAll(":", "-")}${options.full ? "" : ".tmp"}.json`); // git ignores .tmp.json
type Result = EvalCase & Partial<Played> & Partial<ReturnType<typeof check>> & { outcome: "passed" | "failed" | "no answer" | "error"; error?: string };
const results: Result[] = [];

async function resultOf(script: EvalCase): Promise<Result> {
  try {
    const played = await play(api, pace, script);
    const { violations, failures } = check(script, played);
    // A rule that was broken before the model gave up still counts.
    const outcome = violations.length > 0 ? "failed" : played.turns.at(-1)?.unanswered ? "no answer" : failures.length > 0 ? "failed" : "passed";
    return { ...script, outcome, violations, failures, ...played };
  } catch (error) {
    return { ...script, outcome: "error", error: error instanceof Error ? error.message : String(error) };
  }
}

for (const script of cases) {
  const result = await resultOf(script);
  results.push(result);
  writeFileSync(file, JSON.stringify({ model: name, started, cases: results }, null, 1)); // after every case, so that a stopped run isn't lost
  const { outcome, error, violations = [], failures = [] } = result;
  console.log([`${script.id.padStart(3)}  ${outcome.padEnd(9)}  ${script.template}, ${script.profile.city}`, ...(error ? [error] : []), ...violations.map((text) => `VIOLATION: ${text}`), ...failures].join("\n       "));
}
await api.close();
console.log(`Saved ${file}`);
