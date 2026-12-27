/**
 * The real minutes a delivery of `eta_min` takes when `simSpeed` of its minutes pass in a real one, rounded to the nearest. Cooking takes at
 * least a minute and a half (D124), which can add up to a minute. A test in apps/api checks it against core's clock.
 */
export const demoMinutes = (eta_min: number, simSpeed: number) => Math.max(1, Math.round(eta_min / simSpeed));

/** When the food comes, the same words everywhere, so that a card, the checkout and the live map agree. The speed is missing while an older API is live. */
export const arrivalText = (eta_min: number, simSpeed = 1) => `About ${eta_min} min${simSpeed > 1 ? ` (about ${demoMinutes(eta_min, simSpeed)} min in this demo)` : ""}`;
