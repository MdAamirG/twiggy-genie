import type { Road } from "@twiggy/core";

const TIMEOUT_MS = 4000;
/** The demo server's rule: one request a second at most, and an honest User-Agent. */
const APART_MS = 1000;
/** A city ride has a few hundred bends. More than this isn't one. */
const MOST_POINTS = 5000;

const isPoint = (point: unknown): point is [number, number] => Array.isArray(point) && point.length === 2 && point.every((degrees) => typeof degrees === "number" && Number.isFinite(degrees));

/** Ways by road from OSRM's public demo server (D126). */
export function osrm({ get = fetch as typeof fetch, apart = APART_MS } = {}): Road {
  let last: Promise<unknown> = Promise.resolve();

  async function load(from: Parameters<Road>[0], to: Parameters<Road>[1]) {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await get(url, { headers: { "user-agent": "food-delivery-demo" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`OSRM answered ${res.status}`);
    const { routes } = (await res.json()) as { routes?: { geometry?: { coordinates?: unknown } }[] };
    const path = routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(path) || path.length < 2 || path.length > MOST_POINTS || !path.every(isPoint)) throw new Error("OSRM sent no route");
    return path;
  }

  return (from, to) => {
    const mine = last.then(() => load(from, to)).catch((error: unknown) => {
      console.error("No road route:", error);
      return undefined;
    });
    last = mine.then(() => new Promise((resolve) => setTimeout(resolve, apart)));
    return mine;
  };
}
