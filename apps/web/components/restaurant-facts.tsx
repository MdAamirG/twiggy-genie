import { Clock, Star } from "lucide-react";
import { useSession } from "@/components/session";
import { arrivalText } from "@/lib/eta";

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
    <Star aria-hidden="true" className="size-4 fill-current text-star" />
    <span className="sr-only">Rated</span> {value}
  </span>
);

/** The delivery time, as the dataset has it and as it runs in this demo (D129). */
export const Minutes = ({ value }: { value: number }) => {
  const { simSpeed } = useSession();
  return (
    <span className="flex items-start gap-1 font-medium text-foreground tabular-nums">
      <Clock aria-hidden="true" className="size-4 shrink-0" /> {arrivalText(value, simSpeed)}
    </span>
  );
};
