const LINK = "rounded-sm underline underline-offset-2 hover:text-foreground";

/** OpenStreetMap asks that its credit is always visible next to the map, and so does whoever draws the vector tiles. */
export const MapCredit = ({ vector }: { vector?: boolean }) => (
  <>
    {vector && (
      <>
        <a href="https://openfreemap.org" className={LINK}>
          OpenFreeMap
        </a>{" "}
        <a href="https://www.openmaptiles.org" className={LINK}>
          © OpenMapTiles
        </a>{" "}
      </>
    )}
    <a href="https://www.openstreetmap.org/copyright" className={LINK}>
      © OpenStreetMap{!vector && " contributors"}
    </a>
  </>
);
