import { keysFor } from "./words.ts";

/** Where a user is taken to be until they set a pin. */
export const CITY_CENTRES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};
export type City = keyof typeof CITY_CENTRES;

export const CITY_WORDS: Record<City, string[]> = {
  Bengaluru: ["bengaluru", "bangalore", "blr"],
  Mumbai: ["mumbai", "bombay"],
  Delhi: ["delhi", "new delhi"],
  Hyderabad: ["hyderabad", "hyd"],
  Chennai: ["chennai", "madras"],
  Pune: ["pune", "poona"],
};

export const toCity = (text: string): City | undefined => keysFor(CITY_WORDS, text)[0];
