import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { dishes, metadata, openDb, restaurants, seed } from "./index.ts";

const conn = await openDb("memory://");

beforeAll(async () => {
  await conn.migrate();
  await seed(conn.db);
});
afterAll(() => conn.close());

const load = async () => ({
  restaurants: (await conn.db.select().from(restaurants).orderBy(asc(restaurants.id))).map(
    ({ description_raw, ...rest }) => ({ ...rest, description: description_raw.reveal() }),
  ),
  dishes: await conn.db.select().from(dishes).orderBy(asc(dishes.id)),
});

test("loads every restaurant and dish exactly as the dataset gives them", async () => {
  const loaded = await load();

  expect(loaded.restaurants).toHaveLength(120);
  expect(loaded.dishes).toHaveLength(3000);
  expect(loaded.restaurants).toEqual(restaurantRows);
  expect(loaded.dishes).toEqual(dishRows);
});

test("seeding again is skipped while the dataset is unchanged, and overwrites every row once it changes", async () => {
  await conn.db.update(dishes).set({ price: 1 }).where(eq(dishes.id, "D0001"));

  expect(await seed(conn.db)).toBe(false);
  expect((await load()).dishes[0]?.price).toBe(1); // proof that nothing was written

  await conn.db.update(metadata).set({ value: "the hash of an older dataset" });
  expect(await seed(conn.db)).toBe(true);
  expect((await load()).dishes).toEqual(dishRows);
  expect(await seed(conn.db)).toBe(false);
});
