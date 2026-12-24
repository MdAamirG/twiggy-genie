"use client";

import { useEffect, useRef, useState } from "react";
import { MapCredit } from "@/components/map-credit";
import { drawMap } from "@/lib/map";
import { clockTime, type Route } from "@/lib/order";

/** For people who asked for less movement, the rider jumps ahead now and then. */
const STEP_MS = 15_000;

/** Where the rider is. It only adds to the timeline, which says the same in words, so without it nothing is missing. */
export function RiderMap({ route, hasLeft }: { route: Route; hasLeft: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const [tilesMissing, setTilesMissing] = useState(false);
  /** How far this browser's clock is ahead of the server's. */
  const ahead = useRef(0);
  useEffect(() => {
    ahead.current = Date.now() - Date.parse(route.now);
  }, [route.now]);

  const { from, to, leaves_at, arrives_at, approximate, city } = route;
  useEffect(() => {
    const gone = new AbortController();
    let timer: ReturnType<typeof setInterval>;
    async function draw() {
      const still = { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false };
      const drawn = await drawMap(element.current!, still, gone.signal, () => setTilesMissing(true));
      if (!drawn) return;
      const { L, map, marker } = drawn;
      const fit = () => map.fitBounds(L.latLngBounds([from, to]), { padding: [56, 40], maxZoom: 16, animate: false });
      fit();
      map.on("resize", fit);
      L.polyline([from, to], { className: "map-route", interactive: false }).addTo(map);
      marker(from, "Restaurant");
      marker(to, "Home");
      const [leaves, arrives] = [Date.parse(leaves_at), Date.parse(arrives_at)];
      let rider: ReturnType<typeof marker> | undefined;
      const move = () => {
        const part = Math.min(1, (Date.now() - ahead.current - leaves) / (arrives - leaves));
        if (part < 0) return;
        const at = { lat: from.lat + (to.lat - from.lat) * part, lng: from.lng + (to.lng - from.lng) * part };
        if (rider) rider.setLatLng(at);
        else rider = marker(at, "Rider").setZIndexOffset(1000);
      };
      move();
      timer = setInterval(move, matchMedia("(prefers-reduced-motion: reduce)").matches ? STEP_MS : 1000);
    }
    draw().catch(() => setTilesMissing(true)); // Leaflet itself couldn't be loaded
    return () => {
      clearInterval(timer);
      gone.abort();
    };
  }, [from.lat, from.lng, to.lat, to.lng, leaves_at, arrives_at]);

  return (
    <section aria-labelledby="map">
      <h2 id="map" className="mb-3 border-b-4 border-primary pb-1 text-xl font-bold">
        On the map
      </h2>
      {/* z-0 keeps Leaflet's layers under the header and the dialogs. */}
      <div ref={element} role="img" aria-label="A map with the restaurant, your home and the rider between them" className="relative z-0 h-72 rounded-xl border bg-secondary sm:h-96" />
      <div className="mt-2 space-y-1 text-sm">
        <p>
          Simulated route. The rider {hasLeft ? "left" : "leaves"} at about {clockTime(leaves_at)}. <MapCredit />
        </p>
        {approximate && <p>We don’t know your exact spot, so home is shown in the centre of {city}.</p>}
        {tilesMissing && <p>The streets couldn’t be loaded, so the map may be empty behind the route.</p>}
      </div>
    </section>
  );
}
