import { google } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { serve } from "@hono/node-server";
import { deleteIdleUsers, ensureDemoUsers, recordInjections } from "@twiggy/core";
import { openConfiguredDb, seed } from "@twiggy/db";
import { createApp } from "./app.ts";
import { spaced, withFallback } from "./models.ts";

/** Refuses to start with a bad value, rather than fail on every call later. */
function positiveSetting(name: string, fallback: number) {
  const value = Number(process.env[name] || fallback);
  if (value > 0 && Number.isFinite(value)) return value;
  throw new Error(`${name} must be a number above 0`);
}
const confirmTtlSeconds = positiveSetting("CONFIRM_TTL_SECONDS", 300);
const simSpeed = positiveSetting("SIM_SPEED", 1);
const genieDailyLimit = positiveSetting("GENIE_DAILY_LIMIT", 40);

const { LLM_MODEL, LLM_FALLBACK_MODEL = "gemini-3.1-flash-lite", OPENROUTER_MODEL, OPENROUTER_API_KEY, LLM_RPM } = process.env;
// Gemini's key is only read when Genie is used, so the rest of the API works without one.
const gemini = [LLM_MODEL || "gemini-3.5-flash-lite", ...(LLM_FALLBACK_MODEL ? [LLM_FALLBACK_MODEL] : [])].map((id) => google(id));
const models = [
  ...gemini,
  ...(OPENROUTER_MODEL && OPENROUTER_API_KEY
    ? [createOpenAICompatible({ name: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey: OPENROUTER_API_KEY, includeUsage: true })(OPENROUTER_MODEL)]
    : []),
];
console.log(`Genie's models: ${models.map(({ modelId }) => modelId).join(", ")}`);
const genie = withFallback(models, { shared: gemini.length }); // each has its own limits (D92)
// The wait comes before a model's time starts to run.
const model = LLM_RPM ? spaced(genie, positiveSetting("LLM_RPM", 1)) : genie;

const started = performance.now();
const { db, migrate } = await openConfiguredDb();
// If any of these fails, the process exits here instead of serving a half-ready database.
await migrate();
const loaded = await seed(db);
await recordInjections(db, new Date());
await ensureDemoUsers(db, new Date());
console.log(`Database ready in ${Math.round(performance.now() - started)} ms, dataset ${loaded ? "loaded" : "unchanged"}`);

/** The API works without it, so a failure is only logged. */
const cleanUp = () =>
  deleteIdleUsers(db, new Date()).then(
    (count) => console.log(`Deleted ${count} idle test users`),
    (error: unknown) => console.error("Cleanup failed:", error),
  );
void cleanUp();
setInterval(() => void cleanUp(), 24 * 60 * 60 * 1000);

const app = createApp({
  db,
  now: () => new Date(),
  confirmTtlSeconds,
  simSpeed,
  enforceOpenHours: process.env.ENFORCE_OPEN_HOURS === "true",
  genieDailyLimit,
  model,
});

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) => {
  console.log(`API listening on http://localhost:${port}`);
});
