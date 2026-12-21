import { serve } from "@hono/node-server";
import { openConfiguredDb, seed } from "@twiggy/db";
import { createApp } from "./app.ts";

const { db, migrate } = await openConfiguredDb();
// If either fails, the process exits here instead of serving a half-ready database.
await migrate();
await seed(db);

const app = createApp({ db, now: () => new Date() });

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) => {
  console.log(`API listening on http://localhost:${port}`);
});
