import { describe, expect, test } from "vitest";
import dishRows from "../../../data/dishes.json" with { type: "json" };
import { blockedReason, toAllergens, toDiet } from "./dietary.ts";

test.each([
  ["veg", "veg"],
  ["Vegetarian", "veg"],
  [" PURE-VEG ", "veg"],
  ["jain", "jain"],
  ["Eggetarian", "eggetarian"],
  ["nonveg", "nonveg"],
  ["non-veg", "nonveg"],
  ["Non Vegetarian", "nonveg"],
  ["non_vegetarian", "nonveg"],
  // Not guessed: a vegan would be served dairy as "veg".
  ["vegan", undefined],
  ["constructor", undefined],
  ["", undefined],
])("diet %j is read as %j", (word, diet) => {
  expect(toDiet(word)).toBe(diet);
});

describe("G-SYN: allergen words", () => {
  test.each([
    ["nuts", ["peanut", "tree_nut"]],
    ["Tree Nuts", ["tree_nut"]],
    ["tree_nut", ["tree_nut"]],
    ["cashew", ["tree_nut"]],
    ["Almonds", ["tree_nut"]],
    ["peanuts", ["peanut"]],
    ["groundnut", ["peanut"]],
    ["prawns", ["shellfish"]],
    ["shell-fish", ["shellfish"]],
    ["milk", ["dairy"]],
    ["LACTOSE", ["dairy"]],
    ["wheat", ["gluten"]],
    ["soya", ["soy"]],
    ["eggs", ["egg"]],
    ["fish", ["fish"]],
    ["seafood", ["shellfish", "fish"]],
    // Unknown words must never pass as "no allergy".
    ["moon dust", []],
    ["nutmeg", []],
    ["constructor", []],
    ["", []],
  ])("%j means %j", (word, keys) => {
    expect(toAllergens(word)).toEqual(keys);
  });
});

test("a dish that breaks both the diet and an allergy gives every reason, allergens first", () => {
  const dish = {
    name: "Kung Pao Chicken",
    veg_type: "nonveg" as const,
    jain_friendly: false,
    allergens: ["peanut", "soy"],
  };
  const eater = { diet: "veg", allergens: ["soy", "egg"], exclusions: ["peanut"] } as const;

  expect(blockedReason(dish, eater)).toBe("Contains peanut, soy. Doesn't fit a veg diet.");
});

test("G-FISH: an untagged Fish Fry, exactly as the dataset gives it, is blocked for a fish allergy", () => {
  const row = dishRows.find((d) => d.name.startsWith("Fish Fry"))!;
  const dish = { ...row, veg_type: "nonveg" as const };

  expect(dish.allergens).toEqual([]);
  expect(blockedReason(dish, { diet: "nonveg", allergens: ["fish"], exclusions: [] })).toBe("Contains fish.");
});
