type Point = { lat: number; lng: number };

const HANDOVER_MIN = 5;
const MIN_PER_KM = 3; // about 20 km/h in city traffic

/** Minutes from the kitchen to the user, rounded up so that we never promise too early. */
export const travelMin = (restaurant: Point, user: Point) =>
  Math.ceil(HANDOVER_MIN + MIN_PER_KM * distanceKm(restaurant, user));

/** Minutes until delivery. */
export const etaMin = (prepMinutes: number, restaurant: Point, user: Point) => prepMinutes + travelMin(restaurant, user);

/** Great-circle distance (haversine). */
export function distanceKm(a: Point, b: Point) {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
