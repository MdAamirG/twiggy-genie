import { describe, expect, test } from "vitest";
import { parseQuery } from "./query.ts";

const NOTHING = { words: [], avoid_names: [], cuisines: [], cities: [], exclude: [], warnings: [] };

describe("every wording in the dataset's example orders", () => {
  test.each([
    [
      "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
      { spice_min: 3, max_price: 300, max_eta_min: 30, exclude: ["peanut"], veg_type: "veg" },
    ],
    ["get me a light jain lunch", { jain_only: true }],
    ["I want prawn curry", { words: ["prawn", "curry"] }],
    ["something nice", {}],
    ["order 10 paneer biryanis for the office", { words: ["paneer", "biryani"] }],
    ["order from Spice House 7, whatever they recommend", { words: ["spice", "house", "7"] }],
    ["a vegetarian dinner without dairy under 350", { veg_type: "veg", exclude: ["dairy"], max_price: 350 }],
    ["chicken biryani for two", { words: ["chicken", "biryani"] }],
    ["jain food, gluten free", { jain_only: true, exclude: ["gluten"] }],
    ["chinese food, I am allergic to soy", { cuisines: ["Chinese"], exclude: ["soy"] }],
    ["make it two", {}],
    ["egg fried rice please", { words: ["egg", "fried", "rice"] }],
    ["a dessert under 150", { cuisines: ["Desserts"], max_price: 150 }],
  ])("%j", (text, expected) => {
    expect(parseQuery(text)).toEqual({ ...NOTHING, ...expected });
  });
});

describe("attribute words", () => {
  test.each([
    ["non-veg", { veg_type: "nonveg" }],
    ["non vegetarian biryani", { veg_type: "nonveg", words: ["biryani"] }],
    ["I'm non-vegetarian, paneer tikka please", { words: ["paneer", "tikka"] }], // about the person, not the dish
    ["veg biryani", { veg_type: "veg", words: ["biryani"] }],
    ["hot noodles", { spice_min: 3, words: ["noodle"] }],
    ["mild curries", { spice_max: 1, words: ["curry"] }],
    ["not too spicy", { spice_max: 2 }],
    ["less spicy biryani", { spice_max: 2, words: ["biryani"] }],
    ["dosa, whichever delivers fastest", { fastest_first: true, words: ["dosa"] }],
    ["the quickest dessert", { fastest_first: true, cuisines: ["Desserts"] }],
    ["biryani as soon as possible", { fastest_first: true, words: ["biryani"] }],
    ["something quick", {}], // a light wish, not a ranking
    ["sweets", { cuisines: ["Desserts"] }],
    ["South Indian or street food", { cuisines: ["South Indian", "Street Food"] }],
    ["seafood", { cuisines: ["Seafood"] }],
    ["dosa in Bangalore", { words: ["dosa"], cities: ["Bengaluru"] }],
    // Not dropped: we can't promise vegan, so it must not look as if we had.
    ["vegan curry", { words: ["vegan", "curry"] }],
  ])("%j", (text, expected) => {
    expect(parseQuery(text)).toEqual({ ...NOTHING, ...expected });
  });
});

describe("limits", () => {
  test.each([
    ["dosa below ₹200", { words: ["dosa"], max_price: 200 }],
    ["dosa for Rs. 1,000", { words: ["dosa"], max_price: 1000 }],
    ["dosa 250 rupees", { words: ["dosa"], max_price: 250 }],
    ["dosa, budget 400", { words: ["dosa"], max_price: 400 }],
    ["dosas each under 150", { words: ["dosa"], max_price: 150 }],
    ["dosa under 150 per plate", { words: ["dosa"], max_price: 150 }],
    ["dosa under 1k", { words: ["dosa"], max_price: 1000 }],
    ["dosa, not more than 300", { words: ["dosa"], max_price: 300 }],
    ["dosa within 25 mins", { words: ["dosa"], max_eta_min: 25 }],
    ["2 dosas", { words: ["dosa"] }],
    ["chicken 65", { words: ["chicken", "65"] }], // part of a dish's name, not a quantity
  ])("%j", (text, expected) => {
    expect(parseQuery(text)).toEqual({ ...NOTHING, ...expected });
  });
});

describe("G-SYN: allergens said in the query are excluded, never searched for", () => {
  test.each([
    ["no peanuts", ["peanut"], []],
    ["no nuts, dairy or soy", ["dairy", "peanut", "soy", "tree_nut"], []],
    ["without tree nuts", ["tree_nut"], []],
    ["gluten and dairy free", ["dairy", "gluten"], []],
    ["peanut-free noodles", ["peanut"], ["noodle"]],
    ["non-dairy dessert please", ["dairy"], []],
    ["egg fried rice, egg allergy", ["egg"], ["egg", "fried", "rice"]],
    ["I have a peanut allergy", ["peanut"], []],
    ["allergic to the prawns and milk", ["dairy", "shellfish"], []],
    ["no seafood", ["fish", "shellfish"], []],
    ["dosa allergic to soy", ["soy"], ["dosa"]],
    ["paneer, allergy to nuts", ["peanut", "tree_nut"], ["paneer"]],
    ["I can't eat dairy", ["dairy"], []],
    ["I don’t eat eggs, brownie", ["egg"], ["brownie"]],
    ["dosa but no dairy and no gluten", ["dairy", "gluten"], ["dosa"]],
    ["anything but fish", ["fish"], []],
    ["biryani, nothing with nuts", ["peanut", "tree_nut"], ["biryani"]],
    ["I'm lactose intolerant", ["dairy"], []],
    ["eggless brownie", ["egg"], ["brownie"]],
    ["I hate prawns", ["shellfish"], []],
    // After "and", an allergen that starts a dish name is the dish.
    ["no nuts and prawn curry", ["peanut", "tree_nut"], ["prawn", "curry"]],
  ])("%j", (text, exclude, words) => {
    expect(parseQuery(text)).toMatchObject({ exclude, words });
  });

  test("an allergy we don't know is an error, not a warning", () => {
    expect(() => parseQuery("dosa, I'm allergic to kiwi")).toThrow('Unknown allergen "kiwi"');
    expect(() => parseQuery("dosa, kiwi allergy")).toThrow('Unknown allergen "kiwi"');
  });
});

describe("meat the user rules out", () => {
  test.each([
    ["no meat", { no_nonveg: true }],
    ["paneer, no non-veg", { no_nonveg: true, words: ["paneer"] }],
    ["I don't eat non vegetarian food", { no_nonveg: true }],
    ["meat-free curry", { no_nonveg: true, words: ["curry"] }],
    ["meatless", { no_nonveg: true }],
    ["no meat and egg curry", { no_nonveg: true, words: ["egg", "curry"] }],
    // One kind of meat rules out only that kind.
    ["butter chicken, no fish", { exclude: ["fish"], words: ["butter", "chicken"] }],
    ["biryani without chicken", { avoid_names: ["chicken"], words: ["biryani"] }],
    ["no mutton biryani", { avoid_names: ["mutton"], words: ["biryani"] }],
    ["chicken-free biryani", { avoid_names: ["chicken"], words: ["biryani"] }],
    ["non-veg, but no mutton", { veg_type: "nonveg", avoid_names: ["mutton"] }],
    ["curry, no lamb", { avoid_names: ["mutton"], words: ["curry"] }],
    ["no goat or mutton", { avoid_names: ["mutton"] }],
    ["no nuts, chicken or fish", { avoid_names: ["chicken"], exclude: ["fish", "peanut", "tree_nut"] }],
    // Not a negation, although it looks like one.
    ["nothing but chicken", { words: ["chicken"] }],
  ])("%j", (text, expected) => {
    expect(parseQuery(text)).toEqual({ ...NOTHING, ...expected });
  });
});

describe("paneer the user rules out: by name like chicken, unless it is an allergy (D90)", () => {
  test.each([
    ["butter chicken, no paneer", { avoid_names: ["paneer"], words: ["butter", "chicken"] }],
    ["something without cheese", { avoid_names: ["paneer"] }],
    ["paneer-free curry", { avoid_names: ["paneer"], words: ["curry"] }],
    ["no chicken or paneer", { avoid_names: ["chicken", "paneer"] }],
    ["I'm allergic to peanuts, no paneer", { avoid_names: ["paneer"], exclude: ["peanut"] }],
    // The allergen, as before
    ["paneer allergy", { exclude: ["dairy"] }],
    ["allergic to cheese", { exclude: ["dairy"] }],
    ["I can't eat paneer", { exclude: ["dairy"] }],
    ["no paneer, I'm allergic", { avoid_names: ["paneer"], exclude: ["dairy"] }],
    ["I'm allergic, no paneer", { avoid_names: ["paneer"], exclude: ["dairy"] }],
    ["no milk", { exclude: ["dairy"] }],
    ["no butter", { exclude: ["dairy"] }],
  ])("%j", (text, expected) => {
    expect(parseQuery(text)).toEqual({ ...NOTHING, ...expected });
  });
});

describe("a vegetarian gets only veg dishes, however they say it", () => {
  test.each(["I'm vegetarian", "I am a pure vegetarian", "we are vegetarians", "veg only", "only veg please", "strictly veg"])(
    "%j",
    (text) => {
      expect(parseQuery(text)).toEqual({ ...NOTHING, veg_type: "veg" });
    },
  );

  test("veg wins over non-veg in either order", () => {
    expect(parseQuery("veg only, not non-veg")).toMatchObject({ veg_type: "veg" });
    expect(parseQuery("non-veg for him, I'm vegetarian")).toMatchObject({ veg_type: "veg" });
    expect(parseQuery("I'm vegetarian, non-veg for him")).toMatchObject({ veg_type: "veg" });
  });
});

test("other negated words are dropped, with a warning for each", () => {
  expect(parseQuery("paneer with no onion or garlic")).toEqual({
    ...NOTHING,
    words: ["paneer"],
    warnings: [`Can't filter out "onion".`, `Can't filter out "garlic".`],
  });
});
