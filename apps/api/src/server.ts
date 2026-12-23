import { google } from "@ai-sdk/google";
import { serve } from "@hono/node-server";
import { deleteIdleUsers, ensureDemoUsers, recordInjections } from "@twiggy/core";
import { openConfiguredDb, seed } from "@twiggy/db";
import { createApp } from "./app.ts";
import { spaced } from "./models.ts";

/** Refuses to start with a bad value, rather than fail on every call later. */
function positiveSetting(name: string, fallback: number) {
  const value = Number(process.env[name] || fallback);
  if (value > 0 && Number.isFinite(value)) return value;
  throw new Error(`${name} must be a number above 0`);
}
const confirmTtlSeconds = positiveSetting("CONFIRM_TTL_SECONDS", 300);
const simSpeed = positiveSetting("SIM_SPEED", 1);
const genieDailyLimit = positiveSetting("GENIE_DAILY_LIMIT", 40);
// The key is only read when Genie is used, so the rest of the API works without one.
const gemini = google(process.env.LLM_MODEL || "gemini-3.5-flash-lite");
const model = process.env.LLM_RPM ? spaced(gemini, positiveSetting("LLM_RPM", 1)) : gemini;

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
