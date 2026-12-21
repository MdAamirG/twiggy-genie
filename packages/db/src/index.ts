import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";

// Re-exported so that every package shares one copy of drizzle; two copies have incompatible types.
export { asc, eq } from "drizzle-orm";
export * from "./schema.ts";
export { seed } from "./seed.ts";

export type Db = PgDatabase<PgQueryResultHKT>;

const root = join(import.meta.dirname, "../../..");
const migrations = { migrationsFolder: join(import.meta.dirname, "../drizzle") };

/** `DATABASE_URL`, or an embedded database in `.pglite/` when it is empty. */
export const databaseUrl = () => process.env.DATABASE_URL || join(root, ".pglite");

/** Opens Postgres for a `postgres://` URL; otherwise an embedded database at that path, or `memory://`. */
export async function openDb(url: string): Promise<{ db: Db; migrate(): Promise<void>; close(): Promise<void> }> {
  if (/^postgres(ql)?:/.test(url)) {
    const pool = new Pool({ connectionString: url });
    const db = drizzlePg(pool);
    return { db, migrate: () => migratePg(db, migrations), close: () => pool.end() };
  }
  const client = await PGlite.create(url);
  const db = drizzlePglite(client);
  return { db, migrate: () => migratePglite(db, migrations), close: () => client.close() };
}
