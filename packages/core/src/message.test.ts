import { describe, expect, test } from "vitest";
import { asksToChangeRestaurant, isYes, languageOf, leavesChoice, wantsSweets } from "./message.ts";

describe("what counts as a yes (D49)", () => {
  test.each(["yes", "Yes!", " YES. ", "yep", "yeah", "yes please", "Yes, please", "yes, place it", "haan", "ha ji", "Haan, kar do", "theek hai", "kar do", "ok do it", "go ahead", "place it", "order it", "confirm", "👍", "👍🏽"])(
    "%j is one",
    (message) => expect(isYes(message)).toBe(true),
  );

  test.each(["ok", "no", "", "yes but make it two", "yes, but no onions", "yes and add a dosa", "yesterday", "is it yes?", "don't place it", "haan par ek aur", "place it later", "I didn't say yes", "sure?"])(
    "%j isn't",
    (message) => expect(isYes(message)).toBe(false),
  );
});

describe("who may empty a cart from another restaurant: a user who asks for it", () => {
  test.each([
    "change restaurant",
    "Change the restaurant please",
    "switch to another restaurant",
    "I want to order from a different restaurant",
    "let's try another place",
    "empty my cart",
    "clear the cart and get me a dosa",
    "replace my cart with biryani",
    "start over",
    "restaurant change karo",
    "restaurant badal do",
    "dusre restaurant se mangwao",
    "cart khaali kar do",
  ])("%j asks for it", (message) => expect(asksToChangeRestaurant(message)).toBe(true));

  test.each([
    // The three messages after which Genie emptied the cart in manual testing on 23 December.
    "I want something to eat as main dish and I want a little bit of sweet to fulfil my cravings",
    "I want a meal that has both main dish and sweet",
    "order sweet instead",
    "can u also order something sweet under 150",
    "also add a masala dosa from Sweet Corner 85",
    "add a dessert from another restaurant too",
    "look for a place selling both spicy mains and desserts",
    "don't change the restaurant",
    "please do not empty my cart",
    "restaurant mat badlo",
    "is my cart empty?",
    "did you clear my cart?",
    "why did you change the restaurant",
    "yes",
    "",
  ])("%j doesn't", (message) => expect(asksToChangeRestaurant(message)).toBe(false));
});

describe("the language of a message", () => {
  test.each(["Kuch meetha mangwa do", "haan, order kar do", "mujhe dosa chahiye", "2 dosa bhej do yaar", "kitna time lagega", "teekha nahi chahiye", "कुछ मीठा"])("%j is Hinglish", (message) =>
    expect(languageOf(message)).toBe("Hinglish"),
  );

  test.each([
    "I want something sweet", // answered in Hinglish in manual testing
    "no Hindi, english only",
    "I want something to eat as main dish",
    "what about gulab jamun?",
    "broo wtf are u doing",
    "order it to me, hi",
    "chow mein",
    "Chole Bhature and Dal Makhani",
    "fruit salad",
    "👍",
    "",
  ])("%j is English", (message) => expect(languageOf(message)).toBe("English"));
});

test("leaving the choice to Genie", () => {
  const does = ["you choose", "anything is fine", "surprise me", "a dessert, whichever delivers fastest", "order from Spice House 7, whatever they recommend", "the cheapest biryani", "kuch bhi", "aap hi batao", "any of them"];
  const doesnt = ["something sweet", "anything sweet", "I want something sweet", "you decided wrong", "order sweet instead", "where supposed to ask me first what I want whats this", "kuch meetha", "anything but dosa", ""];
  for (const message of does) expect(leavesChoice(message), message).toBe(true);
  for (const message of doesnt) expect(leavesChoice(message), message).toBe(false);
});

test("something sweet, in English or Hinglish", () => {
  for (const message of ["I want something sweet", "what about sweet then?", "a dessert under 150", "Kuch meetha mangwa do", "mithai chahiye"]) expect(wantsSweets(message)).toBe(true);
  for (const message of ["a dosa", "something spicy", ""]) expect(wantsSweets(message)).toBe(false);
});
