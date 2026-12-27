import { serve } from "@hono/node-server";
import { cleanUp, ensureDemoUsers, recordInjections } from "@twiggy/core";
import { openConfiguredDb, seed } from "@twiggy/db";
import { createApp } from "./app.ts";
import { modelsFrom, withFallback } from "./models.ts";
import { osrm } from "./road.ts";
import { openMeteo } from "./weather.ts";

/** Refuses to start with a bad value, rather than fail on every call later. */
function positiveSetting(name: string, fallback: number) {
  const value = Number(process.env[name] || fallback);
  if (value > 0 && Number.isFinite(value)) return value;
  throw new Error(`${name} must be a number above 0`);
}
const confirmTtlSeconds = positiveSetting("CONFIRM_TTL_SECONDS", 300);
const simSpeed = positiveSetting("SIM_SPEED", 1);
const genieDailyLimit = positiveSetting("GENIE_DAILY_LIMIT", 40);

const models = modelsFrom(process.env);
console.log(`Genie's models: ${models.map(({ modelId }) => modelId).join(", ")}`);

const started = performance.now();
const { db, migrate } = await openConfiguredDb();
// If any of these fails, the process exits here instead of serving a half-ready database.
await migrate();
const loaded = await seed(db);
await recordInjections(db, new Date());
await ensureDemoUsers(db, new Date());
console.log(`Database ready in ${Math.round(performance.now() - started)} ms, dataset ${loaded ? "loaded" : "unchanged"}`);

/** The API works without it, so a failure is only logged. */
const everyDay = () =>
  cleanUp(db, new Date()).then(
    (count) => console.log(`Deleted ${count} idle test users`),
    (error: unknown) => console.error("Cleanup failed:", error),
  );
void everyDay();
setInterval(() => void everyDay(), 24 * 60 * 60 * 1000);

const port = Number(process.env.PORT ?? 8787);
const hosted = process.env.RENDER_EXTERNAL_URL; // set by Render
const origins = {
  api: hosted ?? `http://localhost:${port}`,
  web: hosted ? "https://twiggy-genie-web-beta.vercel.app" : process.env.PUBLIC_WEB_URL || "http://localhost:3000",
};

const app = createApp({
  origins,
  db,
  now: () => new Date(),
  confirmTtlSeconds,
  simSpeed,
  enforceOpenHours: process.env.ENFORCE_OPEN_HOURS === "true",
  genieDailyLimit,
  model: withFallback(models),
  weather: openMeteo(() => new Date()),
  road: osrm(),
});

serve({ fetch: app.fetch, port }, () => {
  console.log(`API listening on http://localhost:${port}`);
});
