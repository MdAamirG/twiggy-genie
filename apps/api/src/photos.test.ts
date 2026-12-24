// The web app's dish photos (D77), checked against the dataset.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import dishes from "../../../data/dishes.json" with { type: "json" };
import { baseOf, PHOTOS, photoOf, sizeOf, WITHOUT_PHOTO } from "../../web/lib/dishes.ts";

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
  expect(photoOf("Chocolate Brownie (Special)")).toBeUndefined();
});
