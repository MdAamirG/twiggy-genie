// The API as a Vercel function (D138). Render and local use run server.ts instead.
// It prepares nothing: migrations, the dataset and the demo users are already in the database, put there by server.ts. That keeps
// a cold start short, and /health from waking the database (D37).
import { getRequestListener } from "@hono/node-server";
import { openConfiguredDb } from "@twiggy/db";
import { createApp } from "./app.ts";
import { modelsFrom, withFallback } from "./models.ts";
import { osrm } from "./road.ts";
import { openMeteo } from "./weather.ts";

function required(name: string) {
  const value = process.env[name];
  if (value) return value;
  throw new Error(`${name} is missing`);
}
required("DATABASE_URL"); // or it would open an embedded database, and forget every order

const { db } = await openConfiguredDb();

const app = createApp({
  origins: { api: required("PUBLIC_API_URL"), web: required("PUBLIC_WEB_URL") },
  db,
  now: () => new Date(),
  confirmTtlSeconds: Number(process.env.CONFIRM_TTL_SECONDS || 300),
  simSpeed: Number(process.env.SIM_SPEED || 1),
  enforceOpenHours: process.env.ENFORCE_OPEN_HOURS === "true",
  genieDailyLimit: Number(process.env.GENIE_DAILY_LIMIT || 40),
  model: withFallback(modelsFrom(process.env)),
  weather: openMeteo(() => new Date()),
  road: osrm(),
});

export default getRequestListener(app.fetch);
