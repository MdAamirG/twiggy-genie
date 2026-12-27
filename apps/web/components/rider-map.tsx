"use client";

import { cn } from "cn";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { MapCredit } from "@/components/map-credit";
import { Skeleton } from "@/components/ui/surface";
import { drawMap, type Spot } from "@/lib/map";
import type { Route, Status } from "@/lib/order";
import { partOf, type Point, rideAlong } from "@/lib/ride";

/** For people who asked for less movement, the rider jumps ahead now and then. */
const STEP_MS = 4000;

export type MapProps = {
  route: Route;
  /** The way by road. Undefined while it isn't known, empty when there is none. */
  path: Point[] | undefined;
  status: Status;
  /** How far this browser's clock is ahead of the server's. */
  ahead: number;
  onTilesMissing: () => void;
  /** The streets are there. Until then a skeleton shows. */
  onReady: () => void;
};

/** Most pages have no map, so it is loaded only when one is drawn. */
const RideMap = dynamic(() => import("@/components/ride-map").then((module) => module.RideMap), { ssr: false });

/** Where the rider is. It only adds to the stages, which say the same in words, so without it nothing is missing. */
export function RiderMap(props: Omit<MapProps, "onTilesMissing" | "onReady">) {
  const [flat, setFlat] = useState(false);
  const [tilesMissing, setTilesMissing] = useState(false);
  const [ready, setReady] = useState(false);
  const shared = { ...props, onTilesMissing: () => setTilesMissing(true), onReady: () => setReady(true) };
  return (
    <>
      {/* z-0 keeps the map's layers under the header and the dialogs. */}
      <div role="img" aria-label="A map with the restaurant, your home and the rider between them" className="absolute inset-0 z-0">
        <div className={cn("absolute inset-0 transition-opacity duration-500", !ready && "opacity-0")}>
        {flat ? <FlatMap {...shared} /> : <RideMap {...shared} onFail={() => setFlat(true)} />}
        </div>
        {!ready && <Skeleton className="absolute inset-0 rounded-none" />}
      </div>
      <p className="type-caption absolute top-2 right-2 z-10 max-w-[calc(100%-1rem)] rounded-sm bg-(--glass-solid)/85 px-2 py-1 text-muted-foreground">
        {tilesMissing && "Some streets couldn’t be loaded. "}
        <MapCredit vector={!flat} />
      </p>
    </>
  );
}

/** Seen from above, for browsers that can't draw in three dimensions. */
function FlatMap({ route, path, status, ahead, onTilesMissing, onReady }: MapProps) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef({ status, ahead, onTilesMissing, onReady });
  useEffect(() => {
    latest.current = { status, ahead, onTilesMissing, onReady };
  });

  const { from, to, leaves_at, arrives_at } = route;
  useEffect(() => {
    const gone = new AbortController();
    let timer: ReturnType<typeof setInterval>;
    async function draw() {
      const still = { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false };
      const drawn = await drawMap(element.current!, still, gone.signal, () => latest.current.onTilesMissing(), () => latest.current.onReady());
      if (!drawn) return;
      const { L, map, marker } = drawn;
      const points: Point[] = [[from.lng, from.lat], ...(path ?? []), [to.lng, to.lat]];
      const along = rideAlong(points);
      const spotOf = ([lng, lat]: Point): Spot => ({ lat, lng });
      const fit = () => {
        const wide = matchMedia("(min-width: 48rem)").matches;
        map.fitBounds(L.latLngBounds(points.map(spotOf)), { paddingTopLeft: [wide ? 424 : 40, 56], paddingBottomRight: [40, wide ? 40 : 232], maxZoom: 16, animate: false });
      };
      fit();
      map.on("resize", fit);
      L.polyline(points.map(spotOf), { className: "map-route", interactive: false }).addTo(map);
      marker(from, "Restaurant");
      marker(to, "Home");
      let rider: ReturnType<typeof marker> | undefined;
      const move = () => {
        const now = latest.current.status;
        // They wait at the restaurant until they set off.
        const at = spotOf(along(now === "DELIVERED" ? 1 : now === "OUT_FOR_DELIVERY" ? partOf({ leaves_at, arrives_at }, latest.current.ahead) : 0).at);
        if (rider) rider.setLatLng(at);
        else rider = marker(at, "Rider").setZIndexOffset(1000);
      };
      move();
      timer = setInterval(move, matchMedia("(prefers-reduced-motion: reduce)").matches ? STEP_MS : 1000);
    }
    draw().catch(() => {
      latest.current.onTilesMissing(); // Leaflet itself couldn't be loaded
      latest.current.onReady();
    });
    return () => {
      clearInterval(timer);
      gone.abort();
    };
  }, [from.lat, from.lng, to.lat, to.lng, leaves_at, arrives_at, path]);

  return <div ref={element} className="absolute! inset-0 bg-secondary" />;
}
