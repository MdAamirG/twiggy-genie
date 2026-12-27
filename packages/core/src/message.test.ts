import { describe, expect, test } from "vitest";
import { allergiesIn, asksForMilder, asksForUsual, asksToChangeRestaurant, budgetFor, chatAllergies, limitIn, ordersToCancel, isNo, isYes, languageOf, leavesChoice, wantsSweets } from "./message.ts";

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

describe("what counts as a no to a preview (D123)", () => {
  test.each(["no", "No!", "nope", "no thanks", "No, thank you", "not now", "leave it", "no, leave it", "don't order it", "nahi", "Nahi, rehne do", "rehne do", "nahi chahiye", "abhi nahi", "mat karo", "नहीं", "नहीं, रहने दो", "रहने दो"])(
    "%j is one",
    (message) => {
      expect(isNo(message)).toBe(true);
      expect(isYes(message)).toBe(false);
    },
  );

  test.each(["yes", "ok", "", "no, make it two", "no onions", "no, cancel that", "cancel it", "cancel my order", "nahi, ek aur", "not spicy", "नहीं, दो कर दो"])("%j isn't: it says more, or something else", (message) => expect(isNo(message)).toBe(false));

  test("is answered in its own language", () => {
    expect(["rehne do", "nahi", "mat karo", "रहने दो"].map(languageOf)).toEqual(["Hinglish", "Hinglish", "Hinglish", "Hinglish"]);
    expect(["no", "leave it"].map(languageOf)).toEqual(["English", "English"]);
  });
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

describe("asking for something milder (D54)", () => {
  test.each([
    ...["something less spicy", "Less spicy please!", "a milder one", "make it milder", "that's too spicy for me", "not so spicy", "not that hot", "can it be less hot?"],
    ...["kam teekha chahiye", "thoda kam spicy", "itna teekha nahi", "isse kam mirchi wala", "bahut teekha hai", "teekha kam karo"],
  ])("%j does", (message) => expect(asksForMilder(message)).toBe(true));

  test.each(["something spicy", "a hot coffee", "a mild curry", "more spicy", "is it spicy?", "make it two", "not less spicy", "kuch teekha", "less than 300", ""])("%j doesn't", (message) =>
    expect(asksForMilder(message)).toBe(false),
  );
});

describe("the language of a message", () => {
  test.each(["Kuch meetha mangwa do", "haan, order kar do", "mujhe dosa chahiye", "2 dosa bhej do yaar", "kitna time lagega", "teekha nahi chahiye", "do plate kar do", "isko hata do", "bas itna hi", "कुछ मीठा"])("%j is Hinglish", (message) =>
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
    "can you do two",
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

test("the usual, in English or Hinglish (D81)", () => {
  for (const message of ["order my usual", "My usual from Chaat Hub 1, please", "The usual!", "wahi jo hamesha mangwata hoon", "roz wala order kar do"]) expect(asksForUsual(message), message).toBe(true);
  for (const message of ["one masala dosa", "something unusual", "yes", "kuch bhi", ""]) expect(asksForUsual(message), message).toBe(false);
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

describe("allergies in a message (D54, D89)", () => {
  test.each<[string, string[], string[]]>([
    // Said as an allergy, in English
    ["I'm allergic to peanuts", ["peanut"], []],
    ["a dosa please, soy allergy", ["soy"], []],
    ["I'm lactose intolerant", ["dairy"], []],
    ["allergic to peanuts, soy and dairy", ["dairy", "peanut", "soy"], []],
    ["egg allergy and kiwi allergy", ["egg"], ["kiwi"]],
    ["I have a peanut and kiwi allergy", ["peanut"], ["kiwi"]],
    ["I'm allergic to mustard and sesame seeds, a dosa please", [], ["mustard", "sesame seeds"]],
    ["I have a severe passion fruit allergy. Something sweet please", [], ["passion fruit"]],
    ["I have a kiwi allergy, is that a problem?", [], ["kiwi"]],
    ["one egg biryani, I have a kiwi allergy", [], ["kiwi"]],
    ["a paneer tikka please, I have a peanut allergy", ["peanut"], []],
    ["does this have peanuts? I'm allergic", ["peanut"], []],
    ["no nuts please, I'm allergic", ["peanut", "tree_nut"], []],
    ["I'm not allergic to peanuts but I am allergic to soy", ["soy"], []],
    ["I'm not allergic to peanuts, I'm allergic to soy", ["soy"], []],
    ["no peanuts im allergic", ["peanut"], []],
    ["peanut butter allergy", ["dairy", "peanut"], []],
    ["Allergies: peanuts, soy", ["peanut", "soy"], []],
    ["my allergies are egg and fish", ["egg", "fish"], []],
    ["my kiwi allergy is bad", [], ["kiwi"]],
    // and in Hinglish
    ["kya isme peanut hai? mujhe allergy hai", ["peanut"], []],
    ["mujhe til se bahut allergy hai", [], ["til"]],
    ["mujhe peanut se allergy hai", ["peanut"], []],
    ["mujhe kiwi aur anda se allergy hai", ["egg"], ["kiwi"]],
    ["mujhe allergy hai moongphali se", ["peanut"], []],
    ["bhai doodh ki allergy hai, kuch meetha dikhao", ["dairy"], []],
    // Or as something to leave out
    ["no peanuts please", ["peanut"], []],
    ["can I get a dosa without dairy?", ["dairy"], []],
    ["no nuts or dairy", ["dairy", "peanut", "tree_nut"], []],
    ["a vegetarian dinner without dairy under 350", ["dairy"], []],
    ["anything without nuts, soy or egg", ["egg", "peanut", "soy", "tree_nut"], []],
    ["no dairy products please", ["dairy"], []],
    ["I don't have dairy", ["dairy"], []],
    ["I can't have gluten", ["gluten"], []],
    ["make sure there's no egg in it", ["egg"], []],
    ["no peanuts, egg biryani please", ["peanut"], []],
    ["a nut-free, egg-free meal", ["egg", "peanut", "tree_nut"], []],
    ["I can't eat gluten", ["gluten"], []],
    ["don't add egg, please", ["egg"], []],
    ["a gluten free dosa", ["gluten"], []],
    ["bina anda ke fried rice", ["egg"], []],
    ["peanut mat dalna", ["peanut"], []],
    ["main egg nahi khata", ["egg"], []],
    // Paneer and cheese are all of dairy only if it is more than taste (D90)
    ["paneer allergy", ["dairy"], []],
    ["no paneer please, I'm allergic", ["dairy"], []],
    ["I'm allergic, no paneer please", ["dairy"], []],
    ["no cheese, it makes me sick", ["dairy"], []],
    ["no paneer, it makes me ill", ["dairy"], []],
    ["no paneer, it makes my son ill", ["dairy"], []],
    ["I'm vegan, no paneer", ["dairy"], []],
    ["I can't eat paneer", ["dairy"], []],
    ["main paneer nahi kha sakta", ["dairy"], []],
    ["paneer aur doodh mat dalna", ["dairy"], []],
    ["I'm allergic to peanuts, no paneer please", ["peanut"], []],
  ])("%j", (message, known, unknown) => expect(allergiesIn(message)).toEqual({ known, unknown }));

  // Each would otherwise block a dish, or bring a warning, for the rest of the chat.
  test.each([
    ...["no, egg fried rice please", "No egg fried rice then?", "no I want the paneer one", "not the paneer one, the egg one"],
    ...["why can't I order egg fried rice", "don't you have egg biryani", "is there no fish curry?", "is there no fish?", "I can't find fish"],
    ...["you don't have paneer?", "they don't have fish", "you have no paneer", "there's no fish on the menu", "there is no egg", "Allergies: none", "I'm allergic to nothing"],
    ...["does this have peanuts?", "isme peanut hai kya?", "paneer nahi hai kya", "egg fried rice mat bhejna", "one egg biryani and a fish curry"],
    ...["I am not lactose intolerant", "does the restaurant allow allergic people", "paneer tikka please. I have an allergy"],
    ...["I'm not allergic to peanuts", "I have no allergies", "I don't have any allergies", "no nut allergy", "koi allergy nahi hai", "mujhe peanut se allergy nahi hai"],
    ...["ill have the butter chicken, no paneer", "I'll take a dosa, no cheese"],
    ...["no paneer", "a pizza without cheese", "paneer nahi chahiye", "I don't eat paneer", "cheese-free please", "bina paneer ke", "I have no allergies, just no paneer"],
    ...["do you check allergies?", "any food allergy info?", "I have a severe allergy", "what about my allergies", "without onions", "one dosa", ""],
  ])("%j names none", (message) => expect(allergiesIn(message)).toEqual({ known: [], unknown: [] }));
});

describe("the allergies of a chat (G-CARRY)", () => {
  test("from every message, and whatever the model passed to a tool, in any words", () => {
    expect(chatAllergies(["I'm allergic to soy", "a dosa"], ["Groundnuts", "peanut"])).toEqual({ known: ["peanut", "soy"], unknown: [] });
  });
  test("a word of the model's that can't be checked counts only if the user said it, and isn't a kind of meat, which search can avoid", () => {
    expect(chatAllergies(["kiwis make me ill, no chicken"], ["kiwi", "moonlight", "chicken"])).toEqual({ known: [], unknown: ["kiwi"] });
  });
  test.each([["dairy"], ["paneer"], ["cheese"]])("the model's %j for \"no paneer\" doesn't count, because that is about taste", (word) => {
    expect(chatAllergies(["butter chicken, no paneer"], [word]).known).toEqual([]);
    expect(chatAllergies(["soy allergy", "no paneer"], [word]).known).toEqual(["soy"]);
  });
  test.each([
    ["no paneer", "I'm allergic"],
    ["no paneer", "it upsets my stomach"],
    ["no paneer", "curd is bad for me too"],
    ["paneer makes me ill"],
  ])("but it does in %j", (...messages) => {
    expect(chatAllergies(messages, ["dairy"]).known).toEqual(["dairy"]);
  });
  test("a later message takes nothing back", () => {
    expect(chatAllergies(["soy allergy", "actually soy is fine, I'm not allergic to soy"], []).known).toEqual(["soy"]);
  });
});

describe("a limit for the whole order (G-BUDGET, D58, D91)", () => {
  test.each<[string, number]>([
    ["2 spicy dosas under 300", 300],
    ["order something spicy under 300 that arrives in 30 minutes", 300],
    ["a dosa within ₹250 within 30 minutes", 250],
    ["budget 400", 400],
    ["my budget is ₹1,000", 1000],
    ["Budget: Rs. 400", 400],
    ["raise the budget to 500", 500],
    ["under Rs.300", 300],
    ["under ₹ 300", 300],
    ["budget ₹ 400", 400],
    ["budget Rs 300 - Rs 400", 400],
    // A restaurant's number isn't one.
    ["something from Sweet Co 111, budget 400", 400],
    ["from Urban Junction 109 max 300", 300],
    ["from Sweet Co 111 at most ₹300", 300],
    ["not more than 300", 300],
    ["keep it below 300 rupees", 300],
    ["300 max please", 300],
    ["I only have 200", 200],
    ["biryani under 1k", 1000],
    ["dinner under 1.5k", 1500],
    ["budget 300-400", 400],
    ["under 90 rupees", 90],
    // Hinglish
    ["300 ke andar kuch spicy", 300],
    ["300 se kam mein dosa", 300],
    ["300 ke neeche", 300],
    ["400 ke budget mein", 400],
    ["500 ka budget hai", 500],
    ["mera budget 400 hai", 400],
    ["mera budget sirf 200 hai", 200],
    ["300 se zyada nahi", 300],
    ["200 rupaye tak", 200],
    // "Each" is about the price only right beside it.
    ["one each of dosa and idli, under 300", 300],
    ["each under 150, total under 400", 400],
    ["under 500, no, under 300", 300],
  ])("%j", (message, limit) => expect(limitIn(message)).toBe(limit));

  test.each([
    ...["2 dosas, each under 150", "under 150 each", "3 dosas, each one under ₹150", "150 per plate", "under 200 per person", "budget 150 each", "har ek 150 se kam"],
    ...["under 30 minutes", "within 30-40 min", "in under 100 minutes", "30 minute ke andar", "8 baje tak", "within 2 km"],
    ...["max 2 dosas", "the ₹148 one", "kam se kam 300", "at least 300", "over 300", "Spice House 7", "chicken 65", "10 paneer biryanis", "low budget", ""],
  ])("%j is none", (message) => expect(limitIn(message)).toBeUndefined());
});

describe("the budget for a preview (D91)", () => {
  const budget = (given: Partial<Parameters<typeof budgetFor>[0]>, passed?: number) => budgetFor({ ordered: [], since: [], ...given }, passed);

  test("the newest limit since the last order, whatever the model passes", () => {
    expect(budget({ since: ["2 dosas under 300", "make it spicy"] })).toBe(300);
    expect(budget({ since: ["under 300", "ok, budget 500"] })).toBe(500);
    expect(budget({ since: ["under 300"] }, 5000)).toBe(300);
    expect(budget({ ordered: ["under 300"], since: ["a dosa"] })).toBeUndefined();
  });
  test("else the model's, which may understand what code doesn't, unless it is a limit that has ended or a price per dish", () => {
    expect(budget({ since: ["three hundred at most"] }, 300)).toBe(300);
    expect(budget({ ordered: ["under 300"], since: ["a dosa"] }, 300)).toBeUndefined();
    expect(budget({ since: ["2 dosas, each under 150"] }, 150)).toBeUndefined();
  });
});
