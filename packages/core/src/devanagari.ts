// Hindi speech recognition writes Devanagari, while our word lists are in Latin letters, as people type Hinglish (D119).

/** How our lists spell a word, or the English for it. Written without the dot below and with "ं" for "ँ", which recognisers mix. */
const WORDS: Record<string, string> = {
  // Yes and no
  ...{ हां: "haan", हा: "ha", जी: "ji", ठीक: "theek", है: "hai", कर: "kar", दो: "do", यस: "yes", येस: "yes", ओके: "ok", कन्फर्म: "confirm", कंफर्म: "confirm", प्लीज: "please" },
  ...{ नहीं: "nahi", नही: "nahi", नो: "no", मत: "mat", ना: "na", न: "na", रहने: "rehne", छोड़ो: "leave", छोडो: "leave", लेकिन: "lekin", मगर: "magar", पर: "par", भी: "bhi" },
  // Allergies, and the grammar around them
  ...{ से: "se", का: "ka", की: "ki", के: "ke", को: "ko", और: "aur", या: "ya", बिना: "bina", फ्री: "free" },
  ...{ मुझे: "mujhe", मुझको: "mujhe", मैं: "main", मेरा: "mera", मेरी: "meri", मेरे: "mere", हम: "hum", हमें: "humko", हमारे: "humare", हूं: "hoon", हो: "ho", में: "mein", यह: "yeh", ये: "ye", वो: "wo", वह: "woh" },
  ...{ डालना: "dalna", डालो: "dalo", डाल: "dal", देना: "dena", दे: "de", दीजिए: "do", रखना: "rakhna", खाता: "khata", खाती: "khati", खा: "kha", सकता: "sakta", सकती: "sakti", चाहिए: "chahiye", चाहिये: "chahiye", लेना: "lena", भेजना: "bhejna", भेज: "bhej", भेजो: "bhejo" },
  ...{ बीमार: "bimar", उल्टी: "ulti", पेट: "pet", दर्द: "dard", डॉक्टर: "doctor" },
  // What we can check for
  ...{ मूंगफली: "moongphali", मुंगफली: "moongphali", पीनट: "peanut", पीनट्स: "peanuts", नट: "nut", नट्स: "nuts", काजू: "kaju", बादाम: "badam", पिस्ता: "pista", अखरोट: "akhrot", मूंगफलियों: "moongphali", मूंगफलियां: "moongphali", बादामों: "badam" },
  ...{ दूध: "doodh", दही: "dahi", पनीर: "paneer", घी: "ghee", मक्खन: "makhan", मलाई: "malai", चीज: "cheese", बटर: "butter", क्रीम: "cream", मिल्क: "milk", डेयरी: "dairy", डेरी: "dairy", लैक्टोज: "lactose" },
  ...{ ग्लूटेन: "gluten", ग्लूटन: "gluten", गेहूं: "wheat", मैदा: "maida", आटा: "atta", आटे: "atta", सूजी: "sooji", रवा: "rava", सोया: "soya", सोयाबीन: "soybean", सोय: "soy", टोफू: "tofu" },
  ...{ अंडा: "anda", अंडे: "ande", अंडों: "ande", अंडो: "ande", अण्डा: "anda", अण्डे: "ande", एग: "egg", एग्स: "eggs", मछली: "machhli", मछ्ली: "machhli", मछलियों: "machhli", मछलियां: "machhli", फिश: "fish", टूना: "tuna" },
  ...{ झींगा: "jhinga", झींगे: "jhinga", झींगों: "jhinga", झिंगा: "jhinga", प्रॉन: "prawn", प्रॉन्स: "prawns", श्रिम्प: "shrimp", केकडा: "crab", केकडे: "crab", सीफूड: "seafood", शेलफिश: "shellfish" },
  ...{ आम: "aam", कीवी: "kiwi", किवी: "kiwi", सरसों: "mustard", तिल: "sesame" },
  // Limits
  ...{ रुपये: "rupaye", रुपए: "rupaye", रूपये: "rupaye", रूपए: "rupaye", रुपया: "rupaya", रुपयों: "rupaye", अंदर: "andar", अन्दर: "andar", नीचे: "neeche", तक: "tak", कम: "kam", ज्यादा: "zyada", बजट: "budget", लिमिट: "limit", अंडर: "under", सिर्फ: "sirf", बस: "bas", पास: "paas", हर: "har", एक: "ek", प्लेट: "plate" },
  // Orders, carts and restaurants
  ...{ ऑर्डर: "order", आर्डर: "order", ओर्डर: "order", कैंसिल: "cancel", कैंसल: "cancel", कैन्सल: "cancel", कैंसेल: "cancel", रद्द: "cancel", सब: "sab", सभी: "sabhi", सारे: "saare", दोनों: "dono" },
  ...{ रेस्टोरेंट: "restaurant", रेस्टॉरेंट: "restaurant", रेस्तरां: "restaurant", रेस्टोरेन्ट: "restaurant", चेंज: "change", बदल: "badal", बदलो: "badlo", दूसरा: "dusra", दूसरे: "dusre", दूसरी: "dusri", कार्ट: "cart", खाली: "khaali", साफ: "saaf", करो: "karo", करना: "karna", करके: "karke" },
  ...{ क्या: "kya", क्यों: "kyun", कब: "kab", कहां: "kahan", कितना: "kitna" },
  // Food and choices
  ...{ तीखा: "teekha", तीखी: "teekhi", तीखे: "teekhe", मिर्च: "mirch", मिर्ची: "mirchi", स्पाइसी: "spicy", इतना: "itna", इतनी: "itni", थोडा: "thoda", थोडी: "thodi", बहुत: "bahut", मीठा: "meetha", मीठी: "meethi", मिठाई: "mithai", स्वीट: "sweet" },
  ...{ कुछ: "kuch", कोई: "koi", जो: "jo", सबसे: "sabse", आप: "aap", तुम: "tum", बताओ: "batao", चुनो: "chuno", देख: "dekh", लो: "lo", हमेशा: "hamesha", बार: "baar", पिछली: "pichli", पिछले: "pichle", रोज: "roz", वाला: "wala", यूजुअल: "usual", यूजूअल: "usual" },
  ...{ डोसा: "dosa", मसाला: "masala", इडली: "idli", बिरयानी: "biryani", चिकन: "chicken", मटन: "mutton", राइस: "rice", करी: "curry", वेज: "veg", जैन: "jain" },
};

const pairs = (list: string) => Object.fromEntries(list.split("|").map((pair) => pair.split(" ") as [string, string]));
const CONSONANTS: Record<string, string> = pairs(
  "क k|ख kh|ग g|घ gh|ङ n|च ch|छ chh|ज j|झ jh|ञ n|ट t|ठ th|ड d|ढ dh|ण n|त t|थ th|द d|ध dh|न n|प p|फ f|ब b|भ bh|म m|य y|र r|ल l|ळ l|व v|श sh|ष sh|स s|ह h",
);
const VOWELS: Record<string, string> = pairs(
  "अ a|आ a|इ i|ई i|उ u|ऊ u|ऋ ri|ए e|ऐ ai|ऑ o|ओ o|औ au|ऍ e|ा a|ि i|ी i|ु u|ू u|ृ ri|े e|ै ai|ॅ e|ॉ o|ो o|ौ au|ं n|ः h",
);
/** A word that isn't in the list, letter by letter. Good enough to name it to the user or to match a dish. */
function spell(word: string) {
  const letters = [...word];
  return letters
    .map((letter, at) => {
      const next = letters[at + 1];
      const consonant = CONSONANTS[letter];
      // The "a" that a consonant carries is silent at the end of a word.
      if (consonant) return consonant + (next !== undefined && (next in CONSONANTS || next === "ं") ? "a" : "");
      return VOWELS[letter] ?? "";
    })
    .join("");
}

const fold = (word: string) => word.normalize("NFKC").replace(/़/g, "").replace(/ँ/g, "ं");
const LISTED = new Map(Object.entries(WORDS).map(([word, latin]) => [fold(word), latin]));

/** Recognisers and people spell it in many ways, and one that we miss would drop the allergy. */
const ALLERGY = /^[एऐअऍ]ल[ेैॅ]?र्?ज[िी]/;
const listed = (word: string) => LISTED.get(word) ?? (ALLERGY.test(word) ? (word.endsWith("क") ? "allergic" : "allergy") : undefined);

const convert = (text: string, other: (word: string) => string) =>
  text
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/।/g, ".")
    .replace(/[\p{Script=Devanagari}\u0900-\u0963]+/gu, (word) => listed(fold(word)) ?? other(word));

/** The text in Latin letters, as the word lists have it. Anything that isn't Devanagari stays as it is. */
export const inLatin = (text: string) => convert(text, (word) => spell(fold(word)));

/** The same, but a word that isn't in the list stays Devanagari, for a consent, where a near miss mustn't count. */
export const knownInLatin = (text: string) => convert(text, (word) => word);
