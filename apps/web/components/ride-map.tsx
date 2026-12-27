"use client";

import type { Map as GlMap, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import type { MapProps } from "@/components/rider-map";
import { partOf, type Point, rideAlong } from "@/lib/ride";
import { useDark } from "@/lib/use-dark";

const STYLES = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/dark" };
/** MapLibre can't read our tokens, so these are close to --primary and --card, brighter where the map is dark. */
const LINE = { light: { core: "#007b85", casing: "#ffffff", glow: "#12a3a8" }, dark: { core: "#3ebfc6", casing: "#12292c", glow: "#12a3a8" } };
/** The dark style is a cold black. These warm it up to our own dark theme. */
const WARM: Record<string, string> = { background: "#1c1612", landuse_residential: "#211a15", water: "#12303a", landcover_wood: "#1f2a1e", landuse_park: "#1f2a1e" };
const PITCH = 55;
/** The camera stands a little to the side of the rider, to show more than their back. */
const ASIDE = 28;
const FRAME_MS = 1000 / 45;
/** For people who asked for less movement, the rider only changes place now and then. */
const STILL_STEP_MS = 4000;
/** How long the streets may take before the map shows without all of them. */
const TILES_MS = 4000;
/** How long the style may take before the flat map takes over. */
const PATIENCE_MS = 9000;

/** The sprite: 32 headings in 8 columns, clockwise from facing away. The wheels touch the ground at 79 % of a cell. */
const RIDER = { size: 128, columns: 8, headings: 32, ground: 0.794 };

/** From one heading towards another, the short way round. */
const turn = (from: number, to: number, by: number) => from + ((((to - from + 540) % 360) + 360) % 360 - 180) * Math.min(by, 1);

type Scene = { draw: (path: Point[]) => void; go: (status: MapProps["status"]) => void };

/** The streets in three dimensions, with the rider on the road and a camera that follows. Calls `onFail` where that can't be drawn. */
export function RideMap({ route, path, status, ahead, onFail, onTilesMissing, onReady }: MapProps & { onFail: () => void }) {
  const element = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene>(undefined);
  const dark = useDark();
  const latest = useRef({ path, status, ahead, onFail, onTilesMissing, onReady });
  useEffect(() => {
    latest.current = { path, status, ahead, onFail, onTilesMissing, onReady };
  });

  const { from, to, leaves_at, arrives_at } = route;
  useEffect(() => {
    if (dark === undefined) return;
    const gone = new AbortController();
    const { signal } = gone;
    const theme = dark ? "dark" : "light";
    const fail = () => {
      if (signal.aborted) return;
      gone.abort();
      latest.current.onFail();
    };

    async function build() {
      if (!document.createElement("canvas").getContext("webgl2")) return fail();
      const patience = setTimeout(fail, PATIENCE_MS);
      signal.addEventListener("abort", () => clearTimeout(patience));
      const style = (await (await fetch(STYLES[theme], { signal })).json()) as StyleSpecification;
      // Road numbers and shops are clutter here, and they ask for icons that the style doesn't have.
      style.layers = style.layers.filter(({ id }) => !/shield|^poi/.test(id));
      if (dark) {
        for (const layer of style.layers) {
          const color = WARM[layer.id];
          if (color) layer.paint = layer.type === "background" ? { "background-color": color } : { "fill-color": color };
        }
      }
      const { Map: MapView, Marker, setWorkerUrl } = await import("maplibre-gl");
      setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href); // its own guess doesn't survive bundling
      if (signal.aborted) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const map: GlMap = new MapView({
        ...{ container: element.current!, style, center: [from.lng, from.lat], zoom: 13, pitch: PITCH, interactive: false },
        ...{ attributionControl: false, fadeDuration: 0, pixelRatio: Math.min(devicePixelRatio, 2) }, // our own credit is always visible
      });
      signal.addEventListener("abort", () => map.remove());
      let ready = false;
      map.on("error", () => (ready ? latest.current.onTilesMissing() : undefined));
      await map.once("load");
      if (signal.aborted) return;
      clearTimeout(patience);
      ready = true;

      // Room for the card that floats over the map.
      const wide = matchMedia("(min-width: 48rem)");
      const makeRoom = () => map.setPadding(wide.matches ? { left: 400, right: 0, top: 0, bottom: 0 } : { left: 0, right: 0, top: 0, bottom: 200 });
      makeRoom();
      wide.addEventListener("change", makeRoom, { signal });

      if (!map.getStyle().layers.some(({ type }) => type === "fill-extrusion") && map.getSource("openmaptiles")) {
        map.addLayer({
          ...{ id: "twiggy-buildings", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14 },
          paint: {
            "fill-extrusion-color": "#3a2f29",
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.8,
          },
        });
      }

      let points: Point[] = [[from.lng, from.lat], [to.lng, to.lat]];
      let along = rideAlong(points);
      const line = () => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: points } });
      map.addSource("ride", { type: "geojson", data: line() });
      const round = { "line-cap": "round", "line-join": "round" } as const;
      const { core, casing, glow } = LINE[theme];
      map.addLayer({ id: "ride-glow", type: "line", source: "ride", layout: round, paint: { "line-color": glow, "line-width": 24, "line-blur": 20, "line-opacity": 0.55 } });
      map.addLayer({ id: "ride-casing", type: "line", source: "ride", layout: round, paint: { "line-color": casing, "line-width": 10 } });
      map.addLayer({ id: "ride-core", type: "line", source: "ride", layout: round, paint: { "line-color": core, "line-width": 6 } });

      const pin = (kind: "restaurant" | "home", { lng, lat }: { lng: number; lat: number }) => {
        const mark = document.createElement("div");
        mark.className = `pin pin-${kind}`;
        mark.append(document.createElement("span"));
        new Marker({ element: mark, anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);
        return mark;
      };
      pin("restaurant", from);
      const home = pin("home", to);

      const figure = document.createElement("div");
      figure.className = "rider";
      const sprite = document.createElement("div");
      Object.assign(sprite.style, { width: `${RIDER.size}px`, height: `${RIDER.size}px`, backgroundSize: `${RIDER.columns * RIDER.size}px auto` });
      figure.append(sprite);
      const onRoad: [number, number] = [0, -RIDER.size * RIDER.ground];
      const beside: [number, number] = [64, onRoad[1]]; // parked next to a pin
      const rider = new Marker({ element: figure, anchor: "top", offset: beside });

      let phase: "waiting" | "riding" | "arrived" = "waiting";
      let following = false;
      let { at, bearing: heading } = along(0);
      let camera = heading - ASIDE;
      rider.setLngLat(at).addTo(map);

      const overview = (duration: number) => {
        const [west, east] = [Math.min(from.lng, to.lng), Math.max(from.lng, to.lng)];
        const [south, north] = [Math.min(from.lat, to.lat), Math.max(from.lat, to.lat)];
        map.fitBounds([[west, south], [east, north]], { padding: 72, pitch: still ? 0 : PITCH, bearing: still ? 0 : camera, maxZoom: 16, duration: still ? 0 : duration });
      };
      const follow = (center: Point, zoom: number, duration: number) => {
        following = false;
        map.easeTo({ center, zoom, bearing: camera, pitch: PITCH, duration, essential: true });
        map.once("moveend", () => {
          following = phase === "riding";
        });
      };

      function show(passed: number) {
        const next = along(phase === "arrived" ? 1 : phase === "waiting" ? 0 : partOf({ leaves_at, arrives_at }, latest.current.ahead));
        at = next.at;
        heading = still ? next.bearing : turn(heading, next.bearing, passed * 5);
        rider.setLngLat(at);
        if (following) {
          camera = turn(camera, next.bearing - ASIDE, passed * 0.9);
          map.jumpTo({ center: at, bearing: camera });
        }
        const cell = ((Math.round(((heading - map.getBearing()) * RIDER.headings) / 360) % RIDER.headings) + RIDER.headings) % RIDER.headings;
        sprite.style.backgroundPosition = `${-(cell % RIDER.columns) * RIDER.size}px ${-Math.floor(cell / RIDER.columns) * RIDER.size}px`;
      }

      scene.current = {
        draw: (next) => {
          points = [[from.lng, from.lat], ...next, [to.lng, to.lat]];
          along = rideAlong(points);
          const known = next.length > 0;
          for (const id of ["ride-casing", "ride-core"]) map.setPaintProperty(id, "line-dasharray", known ? undefined : [0.2, 2]);
          void (map.getSource("ride") as unknown as { setData: (data: object) => void }).setData(line());
        },
        go: (status) => {
          const before = phase;
          phase = status === "DELIVERED" ? "arrived" : status === "OUT_FOR_DELIVERY" ? "riding" : "waiting";
          rider.setOffset(phase === "riding" ? onRoad : beside);
          figure.classList.toggle("riding", phase === "riding");
          figure.classList.toggle("waiting", phase === "waiting");
          home.classList.toggle("arrived", phase === "arrived");
          if (still || phase === "waiting") overview(before === phase ? 0 : 800);
          if (phase === "waiting") {
            // Behind the restaurant, seen from home: on the way itself they would look as if they had left.
            const isHomeRight = map.project([to.lng, to.lat]).x > map.project([from.lng, from.lat]).x;
            rider.setOffset([isHomeRight ? -42 : 42, onRoad[1]]);
          }
          if (still || phase === "waiting") return;
          if (phase === "arrived") return follow([to.lng, to.lat], 17, 1600);
          follow(along(partOf({ leaves_at, arrives_at }, latest.current.ahead)).at, 16, 2200);
        },
      };
      scene.current.draw(latest.current.path ?? []);
      scene.current.go(latest.current.status);

      // A hidden tab gets no frames, so there the map costs nothing.
      let last = performance.now();
      const drawn = last;
      let shown = false;
      const frame = (time: number) => {
        if (signal.aborted) return;
        requestAnimationFrame(frame);
        // Not at once: the map asks for the streets of a new view a moment after it moves there.
        if (!shown && time - drawn > 300 && (map.areTilesLoaded() || time - drawn > TILES_MS)) {
          shown = true;
          latest.current.onReady();
        }
        if (time - last < (still ? STILL_STEP_MS : FRAME_MS)) return;
        show(Math.min((time - last) / 1000, 0.25));
        last = time;
      };
      show(1);
      requestAnimationFrame(frame);
    }
    build().catch(fail);
    return () => {
      scene.current = undefined;
      gone.abort();
    };
  }, [dark, from.lat, from.lng, to.lat, to.lng, leaves_at, arrives_at]);

  useEffect(() => scene.current?.draw(path ?? []), [path]);
  useEffect(() => scene.current?.go(status), [status]);

  return <div ref={element} className="absolute! inset-0" />;
}
