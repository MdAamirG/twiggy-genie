import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import type { Db } from "./index.ts";
import { dishes, restaurants } from "./schema.ts";

/** Loads the dataset. Existing rows are overwritten, so it is safe to run on every deploy. */
export async function seed(db: Db) {
  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows.map(({ description, ...rest }) => ({ ...rest, description_raw: description })))
      .onConflictDoUpdate({ target: restaurants.id, set: incomingValues(restaurants) });
    await tx
      .insert(dishes)
      .values(dishRows as (typeof dishes.$inferInsert)[])
      .onConflictDoUpdate({ target: dishes.id, set: incomingValues(dishes) });
  });
}

const incomingValues = (table: PgTable): Record<string, SQL> =>
  Object.fromEntries(Object.keys(getTableColumns(table)).map((name) => [name, sql.raw(`excluded."${name}"`)]));
