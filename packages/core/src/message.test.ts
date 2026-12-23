import { describe, expect, test } from "vitest";
import { allergensIn, asksToChangeRestaurant, ordersToCancel, isYes, languageOf, leavesChoice, wantsSweets } from "./message.ts";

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
  // A restaurant's name isn't a craving: buttons send "<dish> from <restaurant>".
  for (const message of ["Gulab Jamun from Sweet Co 111", "one chole bhature from Sweet Kitchen 81"]) expect(wantsSweets(message)).toBe(false);
  for (const message of ["something sweet under 200", "a dosa from Sweet Corner 85 and something sweet", "a dosa from any place and something sweet under 200"]) {
    expect(wantsSweets(message)).toBe(true);
  }
  // Search refuses an allergy it can't check, but Genie must still be able to answer.
  for (const message of ["I have a kiwi allergy", "mujhe peanut se allergy hai"]) expect(wantsSweets(message)).toBe(false);
});

describe("which orders a message lets Genie cancel (D87)", () => {
  const dosa = { order_id: "ord_1", restaurant: "Dosa Point 1" };
  const curry = { order_id: "ord_2", restaurant: "Masala House 11" };
  const none = { ids: [], most: 0 };

  test.each(["cancel my order", "Cancel it please", "please cancle the order", "order cancel kar do", "mera order cancel karo yaar"])("%j: the only active one", (message) => {
    expect(ordersToCancel(message, [dosa])).toEqual({ ids: ["ord_1"], most: 1 });
    expect(ordersToCancel(message, [dosa, curry])).toEqual(none);
  });

  test.each(["can I cancel my order?", "why was it cancelled", "did you cancel my order?", "don't cancel my order", "order cancel mat karna", "what if I cancel", "where's my food?", "yes", "a dosa", ""])(
    "%j: none, so Genie asks first",
    (message) => expect(ordersToCancel(message, [dosa])).toEqual(none),
  );

  test("a restaurant's name picks one of several, unless two are from there", () => {
    expect(ordersToCancel("cancel the masala house 11 one", [dosa, curry])).toEqual({ ids: ["ord_2"], most: 1 });
    expect(ordersToCancel("cancel the Masala House 1 order", [dosa, curry])).toEqual(none);
    expect(ordersToCancel("cancel my Dosa Point 1 order", [dosa, { ...dosa, order_id: "ord_3" }])).toEqual(none);
  });

  test("all of them, if the user says so", () => {
    for (const message of ["cancel both orders", "cancel all my orders", "dono order cancel kar do"]) {
      expect(ordersToCancel(message, [dosa, curry])).toEqual({ ids: ["ord_1", "ord_2"], most: Infinity });
    }
  });

  test("while something is in the cart or being previewed, \"cancel it\" may mean that instead", () => {
    expect(ordersToCancel("cancel it", [dosa], { inCart: true })).toEqual(none);
    expect(ordersToCancel("cancel my order", [dosa], { inCart: true })).toEqual({ ids: ["ord_1"], most: 1 });
    expect(ordersToCancel("cancel my order", [dosa], { inCart: true, previewed: true })).toEqual(none);
  });

  test("the answer to Genie's question", () => {
    const which = [{ order_id: "ord_1", message: "Cancel number 1" }, { order_id: "ord_2", message: "Cancel number 2" }, { message: "Keep them" }];
    const reply = (message: string, answers = which) => ordersToCancel(message, [dosa, curry], { answers });
    expect(reply("Cancel number 2")).toEqual({ ids: ["ord_2"], most: 1 });
    expect(reply("Keep them")).toEqual(none);
    expect(reply("the second one")).toEqual({ ids: ["ord_1", "ord_2"], most: 1 }); // the model works out which
    expect(reply("both")).toEqual({ ids: ["ord_1", "ord_2"], most: Infinity });
    for (const message of ["yes", "no", "no, keep them", "nahi rehne do", "none", "neither of them", "forget it", "leave them", "never mind"]) expect(reply(message), message).toEqual(none);

    const [one, , keep] = which as [(typeof which)[0], (typeof which)[0], (typeof which)[0]];
    expect(reply("yes", [one, keep])).toEqual({ ids: ["ord_1"], most: 1 });
    expect(reply("add a coke", [one, keep])).toEqual(none);
    const yes = [{ order_id: "ord_1", message: "Yes, cancel it" }, keep];
    for (const message of ["yes, cancel it", "cancel it", "haan cancel karo", "YES CANCEL IT!"]) {
      expect(ordersToCancel(message, [dosa], { answers: yes, inCart: true }), message).toEqual({ ids: ["ord_1"], most: 1 });
    }
    expect(ordersToCancel("don't cancel it", [dosa], { answers: yes, inCart: true })).toEqual(none);
  });
});

describe("allergies said in the chat", () => {
  test.each([
    ["I'm allergic to peanuts", ["peanut"]],
    ["a dosa please, soy allergy", ["soy"]],
    ["mujhe peanut se allergy hai", ["peanut"]],
    ["I have a peanut and kiwi allergy", ["peanut"]],
    ["egg allergy and kiwi allergy", ["egg"]],
    ["allergic to peanuts, soy and dairy", ["dairy", "peanut", "soy"]],
    ["I'm not allergic to peanuts but I am allergic to soy", ["soy"]],
    ["I'm lactose intolerant", ["dairy"]],
  ])("%j", (message, allergens) => expect(allergensIn(message)).toEqual(allergens));

  // Each would otherwise block the dish for the rest of the chat.
  test.each(["no, egg fried rice please", "No egg fried rice then?", "no I want the paneer one", "why can't I order egg fried rice", "is there no fish curry?", "does this have peanuts?", "I'm not allergic to peanuts", "I have a kiwi allergy", ""])(
    "%j names none",
    (message) => expect(allergensIn(message)).toEqual([]),
  );
});
