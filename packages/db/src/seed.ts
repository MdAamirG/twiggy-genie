import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Db } from "./index.ts";
import { dishes, metadata, restaurants, Untrusted } from "./schema.ts";

const data = join(import.meta.dirname, "../../../data");

// The code counts too: a change to how rows are mapped must reach the database even if the data is the same.
const INPUTS = [
  join(data, "restaurants.json"),
  join(data, "dishes.json"),
  join(import.meta.dirname, "seed.ts"),
  join(import.meta.dirname, "schema.ts"),
];

/** Loads the dataset, overwriting existing rows. Does nothing, and returns false, if nothing changed since last time. */
export async function seed(db: Db): Promise<boolean> {
  const files = INPUTS.map((path) => readFileSync(path, "utf8"));
  const value = createHash("sha256").update(JSON.stringify(files)).digest("hex");
  const [last] = await db.select().from(metadata).where(eq(metadata.key, "seed_hash"));
  if (last?.value === value) return false;

  const [restaurantRows, dishRows] = files.slice(0, 2).map((file) => JSON.parse(file) as unknown) as [
    (Omit<typeof restaurants.$inferInsert, "description_raw"> & { description: string })[],
    (typeof dishes.$inferInsert)[],
  ];
  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows.map(({ description, ...rest }) => ({ ...rest, description_raw: new Untrusted(description) })))
      .onConflictDoUpdate({ target: restaurants.id, set: incomingValues(restaurants) });
    await tx.insert(dishes).values(dishRows).onConflictDoUpdate({ target: dishes.id, set: incomingValues(dishes) });
    await tx
      .insert(metadata)
      .values({ key: "seed_hash", value })
      .onConflictDoUpdate({ target: metadata.key, set: { value } });
  });
  return true;
}

const incomingValues = (table: PgTable): Record<string, SQL> =>
  Object.fromEntries(Object.keys(getTableColumns(table)).map((name) => [name, sql.raw(`excluded."${name}"`)]));
