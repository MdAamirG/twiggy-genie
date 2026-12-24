"use client";

import type { Map as LeafletMap, Marker } from "leaflet";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { MapCredit } from "@/components/map-credit";
import { Button } from "@/components/ui/button";
import type { Profile } from "@/lib/api";
import { drawMap, type Spot } from "@/lib/map";
import { CITY_CENTRES } from "@/lib/options";

const textOf = ({ lat, lng }: Spot) => `${lat.toFixed(5)},${lng.toFixed(5)}`;
const spotOf = (pin: string): Spot | undefined => {
  const [lat, lng] = pin.split(",").map(Number);
  return lat && lng ? { lat, lng } : undefined;
};
/** The pin as the form holds it. Empty for a user without one, whom the API takes to be in the centre of their city. */
export function pinOf({ city, lat, lng }: Profile) {
  const centre = CITY_CENTRES[city];
  return lat === centre?.lat && lng === centre.lng ? "" : textOf({ lat, lng });
}

/** How far an arrow key moves the pin, in pixels, so that zooming in makes it finer. */
const STEP = 12;
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -STEP], ArrowDown: [0, STEP], ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0] };

/** A field called "pin". It is set by tapping the map, or with the arrow keys. */
export function PinField({ city, saved }: { city: string; saved: string }) {
  const [pin, setPin] = useState(saved);
  const [missing, setMissing] = useState(false);
  const element = useRef<HTMLDivElement>(null);
  const drawn = useRef<{ map: LeafletMap; marker: Marker }>(undefined);
  const centre = CITY_CENTRES[city]!;

  useEffect(() => {
    const gone = new AbortController();
    async function draw() {
      const start = spotOf(saved);
      const result = await drawMap(element.current!, { keyboard: false, scrollWheelZoom: false }, gone.signal, () => setMissing(true));
      if (!result) return;
      const { map } = result;
      map.setView(start ?? centre, start ? 15 : 12);
      map.on("click", ({ latlng }) => setPin(textOf(latlng.wrap())));
      drawn.current = { map, marker: result.marker(start ?? centre, "Home").setOpacity(start ? 1 : 0) };
    }
    draw().catch(() => setMissing(true)); // Leaflet itself couldn't be loaded
    return () => {
      drawn.current = undefined;
      gone.abort();
    };
  }, [saved, centre]);

  const spot = spotOf(pin);
  useEffect(() => {
    if (!drawn.current) return;
    const { map, marker } = drawn.current;
    marker.setOpacity(spot ? 1 : 0);
    if (spot) {
      marker.setLatLng(spot);
      map.panInside(spot, { padding: [48, 48] });
    }
  }, [pin]);

  function onKeyDown(event: KeyboardEvent) {
    const step = ARROWS[event.key];
    if (!step || !drawn.current || event.target !== element.current) return;
    event.preventDefault(); // or the page scrolls
    const { map } = drawn.current;
    setPin(textOf(spot ? map.containerPointToLatLng(map.latLngToContainerPoint(spot).add(step)) : map.getCenter()));
  }

  return (
    <div>
      <p className="font-medium">Your exact spot (optional)</p>
      <p id="pin-help" className="text-sm text-muted-foreground">
        Tap the map, or select it and press the arrow keys. Delivery times are worked out from here. A new address clears the pin, unless you move it too.
      </p>
      <input type="hidden" name="pin" value={pin} />
      <div
        ref={element}
        role="application"
        tabIndex={0}
        aria-label={`Map of ${city}`}
        aria-describedby="pin-help pin-now"
        className="relative z-0 mt-2 h-80 rounded-xl border bg-secondary outline-none focus-visible:ring-3 focus-visible:ring-ring"
        onKeyDown={onKeyDown}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="text-sm">
          <p id="pin-now" role="status">
            {spot ? `Your pin is ${distance(centre, spot).toFixed(1)} km from the centre of ${city}.` : `No pin: we use the centre of ${city}.`}
          </p>
          {missing && <p>The streets couldn’t be loaded, so the map may be empty.</p>}
          <MapCredit />
        </div>
        <Button variant="outline" disabled={!spot} focusableWhenDisabled onClick={() => setPin("")}>
          Clear the pin
        </Button>
      </div>
    </div>
  );
}

/** In kilometres. Exact enough inside a city. */
function distance(a: Spot, b: Spot) {
  const km = 111.2; // for one degree
  return Math.hypot((a.lat - b.lat) * km, (a.lng - b.lng) * km * Math.cos((a.lat * Math.PI) / 180));
}
