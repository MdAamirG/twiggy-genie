import { describe, expect, test } from "vitest";
import { toAllergens } from "./dietary.ts";
import { allergiesIn, asksForMilder, asksForUsual, asksToChangeRestaurant, chatAllergies, isYes, languageOf, leavesChoice, limitIn, ordersToCancel, rulesOutPaneer, wantsSweets } from "./message.ts";
import { parseQuery } from "./query.ts";

// Hindi speech recognition writes Devanagari, so every rule that reads a message must read that script too (D119).
describe("a yes in Devanagari, under the rules of D49", () => {
  test.each(["हाँ", "हां", "हाँ।", "हाँ जी", "जी हाँ", "ठीक है", "कर दो", "ऑर्डर कर दो", "हाँ ऑर्डर कर दो", "हाँ कर दो", "यस", "कन्फर्म"])("%j is one", (message) => expect(isYes(message)).toBe(true));

  test.each(["नहीं", "हाँ पर दो कर दो", "हाँ लेकिन एक और", "ठीक", "मत करो", "हाँ मत करो", "हान", "जी", "ऑर्डर मत करो", "क्या", "हाँ?? नहीं"])("%j isn't", (message) => expect(isYes(message)).toBe(false));
});

describe("allergies in Devanagari", () => {
  test.each<[string, string[]]>([
    ["मुझे मूंगफली से एलर्जी है", ["peanut"]],
    ["मूँगफली से एलर्जी है, एक मसाला डोसा भेज दो", ["peanut"]],
    ["मुझे दूध और अंडे से एलर्जी है", ["dairy", "egg"]],
    ["मुझे झींगा से एलर्जी है।", ["shellfish"]],
    ["मुझे एलर्जी है काजू से", ["tree_nut"]],
    ["बिना अंडे के कुछ दो", ["egg"]],
    ["अंडा मत डालना", ["egg"]],
    ["मुझे पनीर से एलर्जी है", ["dairy"]],
    ["मछली नहीं चाहिए", ["fish"]],
    ["mujhe मूंगफली se allergy hai", ["peanut"]],
    ["मुझे मूंगफलियों से एलर्जी है", ["peanut"]],
    ["मुझे मछलियों और बादामों से एलर्जी है", ["fish", "tree_nut"]],
  ])("%j", (message, known) => expect(allergiesIn(message)).toEqual({ known, unknown: [] }));

  test("one that can't be checked is reported, never ignored (G-UNKNOWN)", () => {
    expect(allergiesIn("मुझे कीवी से एलर्जी है")).toEqual({ known: [], unknown: ["kiwi"] });
    expect(allergiesIn("मुझे कटहल से एलर्जी है").unknown).toHaveLength(1);
  });

  test.each(["एलर्जी", "ऐलर्जी", "अलर्जी", "एलेर्जी", "अलेर्जी", "एलर्जि", "ऍलर्जी", "एलर्जीज", "एलर्जिक"])("however %j is spelled", (allergy) =>
    expect(allergiesIn(`मुझे दूध से ${allergy} है`).known).toEqual(["dairy"]),
  );

  test("mango isn't taken for the English word am", () => expect(allergiesIn("मुझे आम से एलर्जी है").unknown).toEqual(["aam"]));

  test("one that is denied isn't one, and paneer by taste isn't dairy (D90)", () => {
    expect(allergiesIn("मुझे मूंगफली से एलर्जी नहीं है")).toEqual({ known: [], unknown: [] });
    expect(rulesOutPaneer("पनीर नहीं चाहिए")).toBe(true);
  });

  test("the words are known wherever an allergy is given", () => {
    expect(toAllergens("मूंगफली")).toEqual(["peanut"]);
    expect(chatAllergies(["कुछ अच्छा"], ["दूध"]).known).toEqual(["dairy"]);
    expect(parseQuery("डोसा").words).toEqual(["dosa"]);
  });
});

test.each<[string, number | undefined]>([
  ["300 रुपये के अंदर", 300],
  ["₹300 तक कुछ तीखा", 300],
  ["३०० रुपए से कम", 300],
  ["बजट 400", 400],
  ["दो डोसा", undefined],
])("the limit in %j", (message, limit) => expect(limitIn(message)).toBe(limit));

test("cancelling: a request, but not a refusal or a question", () => {
  const active = [{ order_id: "ord_1", restaurant: "Dosa Place 1" }];
  const ids = (message: string) => ordersToCancel(message, active).ids;
  for (const message of ["ऑर्डर कैंसिल कर दो", "मेरा ऑर्डर रद्द करो"]) expect(ids(message), message).toEqual(["ord_1"]);
  for (const message of ["कैंसिल मत करो", "ऑर्डर कैंसिल नहीं करना", "क्या मैं ऑर्डर कैंसिल कर सकता हूं"]) expect(ids(message), message).toEqual([]);
});

test("the other things that code reads", () => {
  expect(asksToChangeRestaurant("रेस्टोरेंट बदल दो")).toBe(true);
  expect(asksToChangeRestaurant("कार्ट खाली कर दो")).toBe(true);
  expect(asksToChangeRestaurant("रेस्टोरेंट मत बदलो")).toBe(false);
  expect(asksForMilder("कम तीखा चाहिए")).toBe(true);
  expect(leavesChoice("कुछ भी भेज दो")).toBe(true);
  expect(wantsSweets("कुछ मीठा चाहिए")).toBe(true);
  expect(asksForUsual("हमेशा वाला")).toBe(true);
  expect(languageOf("हाँ")).toBe("Hinglish");
});
