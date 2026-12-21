import { expect, test } from "vitest";
import { etaMin } from "./eta.ts";

const home = { lat: 12.9716, lng: 77.5946 };

test("preparation time plus 5 minutes when the restaurant is next door", () => {
  expect(etaMin(20, home, home)).toBe(25);
});

test("adds 3 minutes per km and rounds up", () => {
  // One degree of latitude is 111.195 km, so 0.05 degrees is 5.56 km, or 16.7 minutes.
  expect(etaMin(20, { lat: home.lat + 0.05, lng: home.lng }, home)).toBe(42);
});
