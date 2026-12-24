// Usage: pnpm evals [--only 1-7,12,m3] [--full] [--resume evals/runs/<file>.json]
// Plays the cases against Genie and saves every chat in evals/runs. --full uses the live link's model and its quota for the day, and
// writes the README's table once every case has a result. Without it, the model is LLM_MODEL from .env, which must be another one
// (D93, D114). --resume goes on with a run that stopped, and repeats the cases that got no answer.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { modelsFrom, withFallback } from "../../apps/api/src/models.ts";
import { startApi } from "./api.ts";
import { casesOf, type EvalCase } from "./cases.ts";
import { check } from "./check.ts";
import { pacer } from "./pace.ts";
import { play } from "./play.ts";
import { inReadme, report, type Result, type Run, summarise } from "./report.ts";

const LIVE = "gemini-3.5-flash-lite";
/** After as many cases without an answer, the day's quota is probably used up. */
const GIVE_UP = 3;
const root = join(import.meta.dirname, "../..");
const { values: options } = parseArgs({ options: { only: { type: "string" }, full: { type: "boolean" }, resume: { type: "string" } } });

const name = options.full ? LIVE : process.env.LLM_MODEL;
if (!name || (!options.full && /flash-lite/.test(name))) {
  console.error("Set LLM_MODEL to a model that the live link doesn't use, such as gemma-4-31b-it, or pass --full to use the live link's quota.");
  process.exit(1);
}
const now = new Date().toISOString();
const run: Run = options.resume ? (JSON.parse(readFileSync(options.resume, "utf8")) as Run) : { model: name, started: now, cases: [] };
if (run.model !== name) {
  console.error(`That run was on ${run.model}, not on ${name}.`);
  process.exit(1);
}
const file = options.resume ?? join(root, "evals/runs", `${now.slice(0, 19).replaceAll(":", "-")}${options.full ? "" : ".tmp"}.json`); // git ignores .tmp.json
mkdirSync(join(root, "evals/runs"), { recursive: true });

const finished = (result?: Result) => result?.outcome === "passed" || result?.outcome === "failed";
const results = new Map(run.cases.filter(finished).map((result) => [result.id, result]));
const cases = casesOf(options.only);
const left = cases.filter(({ id }) => !results.has(id));
console.log(`${left.length} cases on ${name}`);

// One model alone, so that the results are about it, and the live link keeps its other two while this runs.
const model = () => modelsFrom({ ...process.env, LLM_MODEL: name, LLM_FALLBACK_MODEL: "", OPENROUTER_MODEL: "" })[0]!;
// A free Gemma often refuses or takes long to start, so a development run asks it several times. A full run waits as long as the live link.
const api = await startApi(options.full ? withFallback([model()]) : withFallback([model(), model(), model(), model()], { firstMs: 25_000, lastFirstMs: 45_000, stepMs: 60_000, skipMs: 1000 }));
// Google allows a Gemini model 15 requests a minute, and Gemma 16,000 tokens, which is about one turn (D35).
const pace = pacer(options.full ? { requests: 8, tokens: 200_000, retries: 1 } : { requests: 8, tokens: 1000, retries: 8, restMs: 10_000 });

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

let unanswered = 0;
for (const script of left) {
  const result = await resultOf(script);
  results.set(script.id, result);
  run.cases = casesOf().flatMap(({ id }) => results.get(id) ?? []);
  writeFileSync(file, JSON.stringify(run)); // after every case, so that a stopped run isn't lost
  const { outcome, error, violations = [], failures = [] } = result;
  console.log([`${script.id.padStart(3)}  ${outcome.padEnd(9)}  ${script.template}, ${script.profile.city}`, ...(error ? [error] : []), ...violations.map((text) => `VIOLATION: ${text}`), ...failures].join("\n       "));
  unanswered = outcome === "no answer" ? unanswered + 1 : 0;
  if (unanswered === GIVE_UP) break;
}
await api.close();

console.log(`\n${report(run)}\n`);
for (const dish of summarise(run.cases, name).invented) console.log(`Named without looking it up, ${dish}`);
const path = relative(root, file);
const waiting = cases.filter(({ id }) => !finished(results.get(id))).length;
if (waiting > 0) console.log(`${waiting} cases have no result yet. Go on with: pnpm evals${options.full ? " --full" : ""}${options.only ? ` --only ${options.only}` : ""} --resume ${path}`);
if (options.full && casesOf().every(({ id }) => finished(results.get(id)))) {
  const readme = join(root, "README.md");
  writeFileSync(readme, inReadme(readFileSync(readme, "utf8"), `${report(run)}\n\nEvery chat of this run: [\`${path}\`](${path})`));
  console.log("The table is in README.md.");
}
console.log(`Saved ${path}`);
