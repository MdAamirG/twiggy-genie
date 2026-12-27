/** [lng, lat], as maps and the API's road have it. */
export type Point = [lng: number, lat: number];

const METRES = 111_200; // in one degree
const RAD = Math.PI / 180;
/** East and north from one point to another, in metres. Exact enough inside a city. */
const step = ([lng, lat]: Point, [toLng, toLat]: Point) => [(toLng - lng) * METRES * Math.cos(lat * RAD), (toLat - lat) * METRES] as const;

/** How far ahead the rider looks, so that a small bend in the data doesn't jerk the handlebars. */
const LOOK_AHEAD_M = 25;

/** Places along a path. `part` goes from 0 at the start to 1 at the door. */
export function rideAlong(points: Point[]) {
  const lengths = points.slice(1).map((point, index) => Math.hypot(...step(points[index]!, point)));
  const total = lengths.reduce((sum, length) => sum + length, 0);

  function after(metres: number): Point {
    let left = Math.min(Math.max(metres, 0), total);
    for (const [index, length] of lengths.entries()) {
      const [from, to] = [points[index]!, points[index + 1]!];
      if (left <= length && length > 0) return [from[0] + ((to[0] - from[0]) * left) / length, from[1] + ((to[1] - from[1]) * left) / length];
      left -= length;
    }
    return points.at(-1)!;
  }

  return (part: number) => {
    const metres = Math.min(Math.max(part, 0), 1) * total;
    // At the door there is nothing ahead, so the rider keeps facing the way they came.
    const back = Math.min(metres, total - LOOK_AHEAD_M);
    const [east, north] = step(after(back), after(back + LOOK_AHEAD_M));
    return { at: after(metres), bearing: Math.atan2(east, north) / RAD };
  };
}

/** How far a route has come, from 0 to 1. `ahead` is how far this browser's clock is ahead of the server's. */
export const partOf = ({ leaves_at, arrives_at }: { leaves_at: string; arrives_at: string }, ahead: number) => {
  const [leaves, arrives] = [Date.parse(leaves_at), Date.parse(arrives_at)];
  return Math.min(1, Math.max(0, (Date.now() - ahead - leaves) / (arrives - leaves)));
};
