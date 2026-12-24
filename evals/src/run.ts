// Usage: pnpm evals [--only 1-7,12,m3] [--full] [--resume <run>.json] [--failed-only <run>.json]
// Plays the cases against Genie and saves every chat in evals/runs. --full uses the live link's models and their quota for the day, and
// writes the README's table once every case has a result. Without it, the model is LLM_MODEL from .env, which must be another one
// (D93, D114). --resume goes on with a run that stopped, and repeats the cases that got no answer. --failed-only plays the cases that failed
// in another run. The exit code is 1 while cases have no result, so a loop can resume until the quota is renewed.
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
const LIVE_FALLBACK = "gemini-3.1-flash-lite";
/** After as many cases without an answer, the day's quota is probably used up. */
const GIVE_UP = 3;
const root = join(import.meta.dirname, "../..");
const { values: options } = parseArgs({ options: { only: { type: "string" }, full: { type: "boolean" }, resume: { type: "string" }, "failed-only": { type: "string" } } });

const name = options.full ? LIVE : process.env.LLM_MODEL;
if (!name || (!options.full && /flash-lite/.test(name))) {
  console.error("Set LLM_MODEL to a model that the live link doesn't use, such as gemma-4-31b-it, or pass --full to use the live link's quota.");
  process.exit(1);
}
const now = new Date().toISOString();
const load = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Run;
const run: Run = options.resume ? load(options.resume) : { model: name, started: now, cases: [] };
if (run.model !== name) {
  console.error(`That run was on ${run.model}, not on ${name}.`);
  process.exit(1);
}
const failed = options["failed-only"] && load(options["failed-only"]).cases.flatMap(({ id, outcome }) => (outcome === "failed" ? id : []));
const cases = casesOf(options.only).filter(({ id }) => !failed || failed.includes(id));
const file = options.resume ?? join(root, "evals/runs", `${now.slice(0, 19).replaceAll(":", "-")}${options.full && cases.length === casesOf().length ? "" : ".tmp"}.json`); // git ignores .tmp.json
mkdirSync(join(root, "evals/runs"), { recursive: true });

const finished = (result?: Result) => result?.outcome === "passed" || result?.outcome === "failed";
const results = new Map(run.cases.filter(finished).map((result) => [result.id, result]));
const left = cases.filter(({ id }) => !results.has(id));
console.log(`${left.length} cases on ${name}`);

const models = (fallback: string) => modelsFrom({ ...process.env, LLM_MODEL: name, LLM_FALLBACK_MODEL: fallback, OPENROUTER_MODEL: "" });
// A free Gemma often refuses or takes long to start, so a development run asks it several times. A full run uses the live link's first two models in the
// same way as the live link. The third isn't Google's, and stays for visitors.
const api = await startApi(options.full ? withFallback(models(LIVE_FALLBACK)) : withFallback([1, 2, 3, 4].flatMap(() => models("")), { firstMs: 25_000, lastFirstMs: 45_000, stepMs: 60_000, skipMs: 1000 }));
// Google allows a Gemini model 15 requests a minute, and Gemma 16,000 tokens, which is about one turn (D35).
const pace = pacer(options.full ? { requests: 8, tokens: 200_000, retries: 1 } : { requests: 8, tokens: 1000, retries: 8, restMs: 30_000 });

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
for (const dish of summarise(run.cases).invented) console.log(`Named without looking it up, ${dish}`);
const path = relative(root, file);
const waiting = cases.filter(({ id }) => !finished(results.get(id))).length;
if (waiting > 0) {
  const again = [options.full && "--full", options.only && `--only ${options.only}`, options["failed-only"] && `--failed-only ${options["failed-only"]}`, `--resume ${path}`];
  console.log(`${waiting} cases have no result yet. Go on with: pnpm evals ${again.filter(Boolean).join(" ")}`);
  process.exitCode = 1;
}
if (options.full && casesOf().every(({ id }) => finished(results.get(id)))) {
  const readme = join(root, "README.md");
  writeFileSync(readme, inReadme(readFileSync(readme, "utf8"), `${report(run)}\n\nEvery chat of this run: [\`${path}\`](${path})`));
  console.log("The table is in README.md.");
}
console.log(`Saved ${path}`);
