import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";

// Re-exported so that every package shares one copy of drizzle; two copies have incompatible types.
export { and, asc, desc, eq, inArray, isNull, like, lt, ne, notInArray, or, type SQL } from "drizzle-orm";
export * from "./schema.ts";
export { seed } from "./seed.ts";

export type Db = PgDatabase<PgQueryResultHKT>;

const root = join(import.meta.dirname, "../../..");
const migrations = { migrationsFolder: join(import.meta.dirname, "../drizzle") };

/** Opens the database from the environment, or an embedded one in `.pglite/` when `DATABASE_URL` is empty. */
export const openConfiguredDb = () =>
  openDb(process.env.DATABASE_URL || join(root, ".pglite"), process.env.DATABASE_URL_UNPOOLED || undefined);

/**
 * Opens Postgres for a `postgres://` URL; otherwise an embedded database at that path, or `memory://`.
 * Migrations go to `migrationUrl`, because they need a direct connection rather than a pooled one.
 */
export async function openDb(
  url: string,
  migrationUrl = url,
): Promise<{ db: Db; migrate: () => Promise<void>; close: () => Promise<void> }> {
  if (/^postgres(ql)?:/.test(url)) {
    const pool = new Pool({ connectionString: url });
    // Neon drops idle connections when it sleeps. Without a listener that would crash the process.
    pool.on("error", (error) => console.error("Idle database connection lost:", error.message));
    const migrate = async () => {
      const direct = new Pool({ connectionString: migrationUrl, max: 1 });
      try {
        await migratePg(drizzlePg(direct), migrations);
      } finally {
        await direct.end();
      }
    };
    return { db: drizzlePg(pool), migrate, close: () => pool.end() };
  }
  const client = await PGlite.create(url);
  const db = drizzlePglite(client);
  return { db, migrate: () => migratePglite(db, migrations), close: () => client.close() };
}
