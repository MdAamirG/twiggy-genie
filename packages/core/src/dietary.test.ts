import { describe, expect, test } from "vitest";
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
  const dish = { veg_type: "nonveg", jain_friendly: false, allergens: ["peanut", "soy"] } as const;
  const user = { diet: "veg", allergens: ["soy", "peanut", "egg"] } as const;

  expect(blockedReason(dish, user)).toBe("Contains peanut, soy. Doesn't fit a veg diet.");
});
