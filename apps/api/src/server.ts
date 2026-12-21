import { serve } from "@hono/node-server";
import { databaseUrl, openDb } from "@twiggy/db";
import { createApp } from "./app.ts";

const { db } = await openDb(databaseUrl());
const app = createApp({ db, now: () => new Date() });

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) => {
  console.log(`API listening on http://localhost:${port}`);
});
