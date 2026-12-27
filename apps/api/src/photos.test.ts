// The web app's dish photos (D77), checked against the dataset.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import dishes from "../../../data/dishes.json" with { type: "json" };
import { baseOf, PHOTOS, photoOf, sizeOf, sizesOf, WITHOUT_PHOTO } from "../../web/lib/dishes.ts";

const PUBLIC = join(import.meta.dirname, "../../web/public");
const names = [...new Set(dishes.map(({ name }) => baseOf(name)))];

test("every dish has a photo or is on the list of dishes without one, and nothing else is on either", () => {
  expect(names).toHaveLength(46);
  expect([...Object.keys(PHOTOS), ...WITHOUT_PHOTO].sort()).toEqual(names.sort());
});

test("every photo's file is there, small, and no other file is", () => {
  const files = Object.keys(PHOTOS).map((name) => photoOf(name)!);
  expect(readdirSync(join(PUBLIC, "dishes")).map((file) => `/dishes/${file}`).sort()).toEqual(files.sort());
  for (const file of files) expect(statSync(join(PUBLIC, file)).size, file).toBeLessThan(50_000);
});

test("every photo has an author, a source and a licence that allows it", () => {
  for (const [name, { title, author, page, license, licenseUrl }] of Object.entries(PHOTOS)) {
    expect(title.trim() && author.trim(), name).toBeTruthy();
    expect(page, name).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    expect(license, name).toMatch(/^(CC0|CC BY(-SA)? [234]\.0)$/);
    expect(licenseUrl, name).toMatch(/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\//);
  }
});

test("all versions of a dish share its photo, and one without a photo has none", () => {
  expect(photoOf("Masala Dosa (Large)")).toBe(photoOf("Masala Dosa"));
  expect(photoOf("Veg Thali (Coastal) (Large)")).toBe("/dishes/veg-thali-coastal.webp");
  expect(sizeOf("Veg Thali (Coastal) (Large)")).toBe("Large");
  expect(sizeOf("Veg Thali (Coastal)")).toBe("Standard");
  expect(photoOf("Grilled Chicken Bowl (Special)")).toBeUndefined();
});

test("no menu offers the same label twice, and only two that look the same in every way become one (D130)", () => {
  const cards = [...Map.groupBy(dishes, ({ restaurant_id, name }) => `${restaurant_id} ${baseOf(name)}`).values()];
  let offered = 0;
  for (const versions of cards) {
    const labels = sizesOf(versions, () => false).map(({ label }) => label);
    expect(new Set(labels).size, `${versions[0]!.restaurant_id} ${versions[0]!.name}`).toBe(labels.length);
    offered += labels.length;
  }
  expect(dishes.length - offered).toBeLessThan(30);
});

test("a size is told apart by its price, then its rating, and one that is in the cart stays", () => {
  const plain = { id: "a", name: "Kadai Paneer", price: 300, rating: 4 };
  const labels = (...versions: (typeof plain)[]) => sizesOf(versions, () => false).map(({ label }) => label);
  expect(labels(plain, { ...plain, id: "b", price: 1250 }, { ...plain, id: "c", name: "Kadai Paneer (Large)" })).toEqual(["Standard · ₹300", "Standard · ₹1,250", "Large · ₹300"]);
  expect(labels(plain, { ...plain, id: "b", rating: 4.5 })).toEqual(["Standard · ₹300 · 4 ★", "Standard · ₹300 · 4.5 ★"]);
  expect(sizesOf([plain, { ...plain, id: "b" }], ({ id }) => id === "b").map(({ version }) => version.id)).toEqual(["b"]);
});
