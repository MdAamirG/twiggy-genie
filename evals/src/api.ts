// The real API on an in-memory database with the real dataset, in this process, so that the checks can read the same database (D114).
import { recordInjections } from "@twiggy/core";
import { openDb, seed } from "@twiggy/db";
import { createApp } from "../../apps/api/src/app.ts";

export async function startApi(model: Parameters<typeof createApp>[0]["model"]) {
  const { db, migrate, close } = await openDb("memory://");
  await migrate();
  await seed(db);
  await recordInjections(db, new Date());
  // As in production, except that orders don't move faster than real time, so that one can still be cancelled.
  const origins = { api: "http://api.test", web: "http://web.test" };
  const app = createApp({ origins, db, model, now: () => new Date(), enforceOpenHours: false, confirmTtlSeconds: 300, simSpeed: 1, genieDailyLimit: 40 });
  return { app, db, close };
}
export type Api = Awaited<ReturnType<typeof startApi>>;
