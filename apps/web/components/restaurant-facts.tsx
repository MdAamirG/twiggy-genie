import { Clock, Star } from "lucide-react";

export type Restaurant = { id: string; name: string; city: string; cuisine: string; rating: number; price_band: number };

export const RestaurantFacts = ({ restaurant: { cuisine, price_band, rating }, eta_min }: { restaurant: Restaurant; eta_min?: number }) => (
  <p className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
    <span>{cuisine}</span>
    <span>
      <span aria-hidden="true">{"₹".repeat(price_band)}</span>
      <span className="sr-only">Price level {price_band} of 3</span>
    </span>
    <Rating value={rating} />
    {eta_min !== undefined && <Minutes value={eta_min} />}
  </p>
);

export const Rating = ({ value }: { value: number }) => (
  <span className="flex items-center gap-1 font-semibold text-foreground tabular-nums">
    <Star aria-hidden="true" className="size-4 fill-current text-success" />
    <span className="sr-only">Rated</span> {value}
  </span>
);

export const Minutes = ({ value }: { value: number }) => (
  <span className="flex items-center gap-1 font-semibold text-foreground tabular-nums">
    <Clock aria-hidden="true" className="size-4" /> {value} min
  </span>
);
