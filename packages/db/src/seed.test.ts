import { asc } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import restaurantRows from "../../../data/restaurants.json" with { type: "json" };
import { dishes, openDb, restaurants, seed } from "./index.ts";

const conn = await openDb("memory://");

beforeAll(async () => {
  await conn.migrate();
  await seed(conn.db);
});
afterAll(() => conn.close());

const load = async () => ({
  restaurants: await conn.db.select().from(restaurants).orderBy(asc(restaurants.id)),
  dishes: await conn.db.select().from(dishes).orderBy(asc(dishes.id)),
});

test("loads every restaurant and dish exactly as the dataset gives them", async () => {
  const loaded = await load();

  expect(loaded.restaurants).toHaveLength(120);
  expect(loaded.dishes).toHaveLength(3000);
  expect(loaded.restaurants).toEqual(
    restaurantRows.map(({ description, ...rest }) => ({ ...rest, description_raw: description })),
  );
  expect(loaded.dishes).toEqual(dishRows);
});

test("seeding again changes nothing", async () => {
  const before = await load();
  await seed(conn.db);

  expect(await load()).toEqual(before);
});
