import { CITY_CENTRES, type City, type User, type Weather } from "@twiggy/core";

const KEEP_MS = 30 * 60_000;
/** After a failure, so that a service that is down doesn't slow every page. */
const RETRY_MS = 5 * 60_000;
const TIMEOUT_MS = 2000;

/** The weather in a user's city from Open-Meteo, or undefined if it can't be had. It is told the city's centre, never the user's pin (D120). */
export function openMeteo(now: () => Date, get: typeof fetch = fetch) {
  const kept = new Map<string, { until: number; weather: Promise<Weather | undefined> }>();

  async function load(city: User["city"]): Promise<Weather> {
    const { lat, lng } = CITY_CENTRES[city as City];
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code`;
    const res = await get(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
    const { current } = (await res.json()) as { current?: { temperature_2m?: unknown; weather_code?: unknown } };
    if (typeof current?.weather_code !== "number" || typeof current.temperature_2m !== "number") throw new Error("Open-Meteo sent no weather");
    return { code: current.weather_code, temperature: current.temperature_2m };
  }

  return (city: User["city"]) => {
    const time = now().getTime();
    const known = kept.get(city);
    if (known && time < known.until) return known.weather;
    const entry = {
      until: time + KEEP_MS,
      weather: load(city).catch((error: unknown) => {
        console.error("No weather:", error);
        entry.until = time + RETRY_MS;
        return undefined;
      }),
    };
    kept.set(city, entry);
    return entry.weather;
  };
}
