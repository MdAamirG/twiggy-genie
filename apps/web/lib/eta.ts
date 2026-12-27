/** In the demo, cooking never takes less than this in real time (D124). */
const LEAST_COOKING_MIN = 1.5;
/** The menus' dishes take 10 to 25 minutes. Not every answer of the API says how long its own does, and the two ends are half a minute from this one. */
const USUAL_PREP_MIN = 15;

/** The real minutes a delivery of `eta_min` takes when `simSpeed` of its minutes pass in a real one. A test in apps/api checks it against core's clock. */
export const demoMinutes = (eta_min: number, simSpeed: number) =>
  Math.max(1, Math.round((eta_min - USUAL_PREP_MIN) / simSpeed + Math.max(LEAST_COOKING_MIN, USUAL_PREP_MIN / simSpeed)));

/** When the food comes, the same words everywhere, so that a card, the checkout and the live map agree. The speed is missing while an older API is live. */
export const arrivalText = (eta_min: number, simSpeed = 1) => `About ${eta_min} min${simSpeed > 1 ? ` (about ${demoMinutes(eta_min, simSpeed)} min in this demo)` : ""}`;
