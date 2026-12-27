// Dish names and photos. A test in apps/api checks them against the dataset.

const SIZE = / \((Regular|Large|Special|Combo)\)$/;
export const baseOf = (name: string) => name.replace(SIZE, "");
export const sizeOf = (name: string) => SIZE.exec(name)?.[1] ?? "Standard";

type Version = { name: string; price: number; rating: number };
/**
 * The versions of one dish, each with a label of its own: its size and price, and its rating where the dataset has the same size at the same
 * price twice. Of two that even share that, only one is offered. Their allergens are the same: the one that `isTaken`, or else the first.
 */
export function sizesOf<V extends Version>(versions: V[], isTaken: (version: V) => boolean) {
  const sizeAndPrice = ({ name, price }: V) => `${sizeOf(name)} · ₹${price.toLocaleString("en-IN")}`;
  return [...Map.groupBy(versions, sizeAndPrice)].flatMap(([label, alike]) =>
    [...Map.groupBy(alike, ({ rating }) => rating)].map(([rating, twins], _, all) => ({
      version: twins.find(isTaken) ?? twins[0]!,
      label: all.length > 1 ? `${label} · ${rating} ★` : label,
    })),
  );
}

type Credit = { title: string; author: string; page: string; license: string; licenseUrl: string };

/** One photo per dish, all from Wikimedia Commons and approved by the owner (D77, D112). Cut to a square of 320 px. */
export const PHOTOS: Record<string, Credit> = {
  "Mysore Masala Dosa": {
    ...{ title: "Mysore Masala Dosa", author: "Arjunm101", page: "https://commons.wikimedia.org/wiki/File:Mysore_Masala_Dosa.jpg" },
    ...{ license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/" },
  },
  "Chettinad Chicken": {
    ...{ title: "Chicken Chettinad", author: "Thamizhpparithi Maari", page: "https://commons.wikimedia.org/wiki/File:Chicken_Chettinad.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Idli Sambar": {
    ...{ title: "Idli sambar and coconut chutney", author: "VeenaNair", page: "https://commons.wikimedia.org/wiki/File:Idli_sambar_and_coconut_chutney.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Medu Vada": {
    ...{ title: "Medu Vadas", author: "Mdsmds0", page: "https://commons.wikimedia.org/wiki/File:Medu_Vadas.JPG" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Masala Dosa": {
    ...{ title: "Masala Dosa in Banana Leaf with Chutney", author: "ideowl", page: "https://commons.wikimedia.org/wiki/File:Masala_Dosa_in_Banana_Leaf_with_Chutney.jpg" },
    ...{ license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0" },
  },
  "Lemon Rice": {
    ...{ title: "Lemon Rice in Kerala", author: "Ganesh Gore", page: "https://commons.wikimedia.org/wiki/File:Lemon_Rice_in_Kerala.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Veg Manchurian": {
    ...{ title: "Veg manchurian Balls", author: "Fatimahope", page: "https://commons.wikimedia.org/wiki/File:Veg_manchurian_Balls.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Kung Pao Chicken": {
    ...{ title: "2016-08-14 Kung Pao Chicken dish in Beijing anagoria", author: "Anagoria", page: "https://commons.wikimedia.org/wiki/File:2016-08-14_Kung_Pao_Chicken_dish_in_Beijing_anagoria.jpg" },
    ...{ license: "CC BY 3.0", licenseUrl: "https://creativecommons.org/licenses/by/3.0" },
  },
  "Chilli Paneer": {
    ...{ title: "Paneer Chilli, Bengaluru (2026) 02", author: "Gpkp", page: "https://commons.wikimedia.org/wiki/File:Paneer_Chilli,_Bengaluru_(2026)_02.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Schezwan Fried Rice": {
    ...{ title: "Veg Triple Schezwan Fried Rice Vishwanand 2026-01-28", author: "Sakurakat", page: "https://commons.wikimedia.org/wiki/File:Veg_Triple_Schezwan_Fried_Rice_Vishwanand_2026-01-28.jpg" },
    ...{ license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.en" },
  },
  "Egg Fried Rice": {
    ...{ title: "Fried rice with egg", author: "ProjectManhattan", page: "https://commons.wikimedia.org/wiki/File:Fried_rice_with_egg.jpg" },
    ...{ license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0" },
  },
  "Veg Hakka Noodles": {
    ...{ title: "Veg Hakka Noodles", author: "अम्बिका साव", page: "https://commons.wikimedia.org/wiki/File:Veg_Hakka_Noodles.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Paneer Biryani": {
    ...{ title: "Panner Vegetable Hyderabad Biryani", author: "Kasyap", page: "https://commons.wikimedia.org/wiki/File:Panner_Vegetable_Hyderabad_Biryani.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Egg Biryani": {
    ...{ title: "An Egg Biryani", author: "Thamizhpparithi Maari", page: "https://commons.wikimedia.org/wiki/File:An_Egg_Biryani.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Veg Dum Biryani": {
    ...{ title: "Veg Kaju Dum Biryani", author: "Karan Aggarwal", page: "https://commons.wikimedia.org/wiki/File:Veg_Kaju_Dum_Biryani.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Mutton Biryani": {
    ...{ title: "Mutton biryani made with lamb", author: "GrammarFascist", page: "https://commons.wikimedia.org/wiki/File:Mutton_biryani_made_with_lamb.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Hyderabadi Chicken Biryani": {
    ...{ title: "Hyderabadi Dum Ki Biryani", author: "Miansari66", page: "https://commons.wikimedia.org/wiki/File:Hyderabadi_Dum_Ki_Biryani.JPG" },
    ...{ license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.en" },
  },
  "Pav Bhaji": {
    ...{ title: "Pav Bhaji at Home", author: "Nundhaa", page: "https://commons.wikimedia.org/wiki/File:Pav_Bhaji_at_Home.JPG" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Vada Pav": {
    ...{ title: "Vada Paav", author: "Yakshitha", page: "https://commons.wikimedia.org/wiki/File:Vada_Paav.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Pani Puri": {
    ...{ title: "Crispy Pani Puri", author: "Teena Sometimes", page: "https://commons.wikimedia.org/wiki/File:Crispy_Pani_Puri.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Dabeli": {
    ...{ title: "Dhamakedar Dabeli", author: "Aparna Rao 72", page: "https://commons.wikimedia.org/wiki/File:Dhamakedar_Dabeli.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Bhel Puri": {
    ...{ title: "Bhelpuri, street food of India", author: "Mahimaagarwal557", page: "https://commons.wikimedia.org/wiki/File:Bhelpuri,_street_food_of_India.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Chicken Kathi Roll": {
    ...{ title: "Chicken-kathi-roll-recipe", author: "Vivekpat30", page: "https://commons.wikimedia.org/wiki/File:Chicken-kathi-roll-recipe.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Sprouts Chaat": {
    ...{ title: "Sprout chaat", author: "Sraddhs", page: "https://commons.wikimedia.org/wiki/File:Sprout_chaat.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Quinoa Salad": {
    ...{ title: "Summer Quinoa Salad (Vegan) (7475479352)", author: "Jennifer from Vancouver, Canada", page: "https://commons.wikimedia.org/wiki/File:Summer_Quinoa_Salad_(Vegan)_(7475479352).jpg" },
    ...{ license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0" },
  },
  "Rasmalai": {
    ...{ title: "Rasa malai", author: "Subhransuphotography", page: "https://commons.wikimedia.org/wiki/File:Rasa_malai.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Fruit Custard": {
    ...{ title: "Fruit Custard at home", author: "Nive Selvaraju", page: "https://commons.wikimedia.org/wiki/File:Fruit_Custard_at_home.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Peanut Chikki": {
    ...{ title: "Gur Badam or Chikki", author: "Pinakpani", page: "https://commons.wikimedia.org/wiki/File:Gur_Badam_or_Chikki.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Gulab Jamun": {
    ...{ title: "Goolab Jamun served hot", author: "Sibasis21", page: "https://commons.wikimedia.org/wiki/File:Goolab_Jamun_served_hot.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Jeera Rice": {
    ...{ title: "Jeera Rice", author: "Choudhuryabir", page: "https://commons.wikimedia.org/wiki/File:Jeera_Rice.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Chole Bhature": {
    ...{ title: "Bikaner chole bhature", author: "Aleemk72", page: "https://commons.wikimedia.org/wiki/File:Bikaner_chole_bhature.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Dal Makhani": {
    ...{ title: "Dal Makhani", author: "Miansari66", page: "https://commons.wikimedia.org/wiki/File:Dal_Makhani..JPG" },
    ...{ license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.en" },
  },
  "Aloo Paratha": {
    ...{ title: "Aloo Paratha (96238)", author: "Gannu03", page: "https://commons.wikimedia.org/wiki/File:Aloo_Paratha_(96238).jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Rogan Josh": {
    ...{ title: "Rogan Josh Kashmiri", author: "Spice Eats", page: "https://commons.wikimedia.org/wiki/File:Rogan_Josh_Kashmiri.jpg" },
    ...{ license: "CC BY 3.0", licenseUrl: "https://creativecommons.org/licenses/by/3.0" },
  },
  "Butter Chicken": {
    ...{ title: "Butter Chicken 0000x0000 0", author: "Joe mon bkk", page: "https://commons.wikimedia.org/wiki/File:Butter_Chicken_0000x0000_0.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Paneer Butter Masala": {
    ...{ title: "Paneer butter masala 2", author: "Gannu03", page: "https://commons.wikimedia.org/wiki/File:Paneer_butter_masala_2.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Kadai Paneer": {
    ...{ title: "Kadai Paneer Recipe", author: "Saishalini7", page: "https://commons.wikimedia.org/wiki/File:Kadai_Paneer_Recipe.JPG" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Veg Thali (Coastal)": {
    ...{ title: "'5' A vegetarian thali, traditional style of serving a meal in India", author: "Ankur P", page: "https://commons.wikimedia.org/wiki/File:%275%27_A_vegetarian_thali,_traditional_style_of_serving_a_meal_in_India.jpg" },
    ...{ license: "CC BY-SA 2.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0" },
  },
  "Fish Fry": {
    ...{ title: "A fried fish, cox's bazar", author: "Ferdous", page: "https://commons.wikimedia.org/wiki/File:A_fried_fish,_cox%27s_bazar.jpg" },
    ...{ license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0" },
  },
  "Crab Masala": {
    ...{ title: "Crab Curry", author: "Neil1422", page: "https://commons.wikimedia.org/wiki/File:Crab_Curry.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Rava Upma": {
    ...{ title: "UPMA..!!", author: "YKanchan07", page: "https://commons.wikimedia.org/wiki/File:UPMA..!!.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Prawn Curry": {
    ...{ title: "Bangladeshi Prawn Curry", author: "Jubair1985", page: "https://commons.wikimedia.org/wiki/File:Bangladeshi_Prawn_Curry.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Chocolate Brownie": {
    ...{ title: "Chocolate-brownie-hachatw", author: "JefferySAC", page: "https://commons.wikimedia.org/wiki/File:Chocolate-brownie-hachatw.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
  "Millet Khichdi": {
    ...{ title: "Kodo millet khichdi", author: "Medhi jyoti", page: "https://commons.wikimedia.org/wiki/File:Kodo_millet_khichdi.jpg" },
    ...{ license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  },
};

/** No accurate photo was found, or its author isn't known. A plain tile is better than a wrong photo. */
export const WITHOUT_PHOTO = ["Paneer Tikka Salad", "Grilled Chicken Bowl"];

/** Where the photo of a dish is, in any of its versions. */
export function photoOf(name: string) {
  const base = baseOf(name);
  return base in PHOTOS ? `/dishes/${base.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "")}.webp` : undefined;
}
