import type { Map as LeafletMap, MapOptions } from "leaflet";
import "leaflet/dist/leaflet.css";

export type Spot = { lat: number; lng: number };

/** Leaflet needs a browser, and most pages have no map, so it is loaded only when one is drawn. The signal removes the map, or stops it from being drawn. */
export async function drawMap(element: HTMLElement, options: MapOptions, signal: AbortSignal, onTilesMissing: () => void, onTiles?: () => void) {
  const L = await import("leaflet");
  if (signal.aborted) return undefined;
  const map: LeafletMap = L.map(element, { attributionControl: false, ...options }); // the credit is on the page, where it's always visible
  signal.addEventListener("abort", () => map.remove());
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).on("tileerror", onTilesMissing).on("load", () => onTiles?.()).addTo(map);
  /** A dot with a word next to it. The words are ours, because Leaflet reads them as HTML. */
  const marker = (at: Spot, word: "Restaurant" | "Home" | "Rider") =>
    L.marker(at, { interactive: false, keyboard: false, icon: L.divIcon({ className: `map-spot map-${word.toLowerCase()}`, html: `<span>${word}</span>`, iconSize: [0, 0] }) }).addTo(map);
  return { L, map, marker };
}
