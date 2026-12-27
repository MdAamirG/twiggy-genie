"use client";

import { Popover } from "@base-ui/react/popover";
import { cn } from "cn";
import { ChevronDown, Lock, Search, SearchX, ShieldCheck, Star, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CartBar } from "@/components/cart";
import { DishPhoto, PhotoCredits } from "@/components/dish-photo";
import { SEARCH_ID } from "@/components/header";
import { Minutes, type Restaurant } from "@/components/restaurant-facts";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Chip } from "@/components/ui/chip";
import { NativeSelectOption } from "@/components/ui/native-select";
import { Ambient, Card, EmptyState, Loading, Page, Skeleton } from "@/components/ui/surface";
import { WelcomeCard } from "@/components/welcome-card";
import { SuggestionCard, useSuggestion } from "@/components/suggestion";
import { UsualCard, useUsual } from "@/components/usual";
import { VegMark, type VegType } from "@/components/veg-mark";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { rupees } from "@/lib/cart";
import { photoOf } from "@/lib/dishes";
import { CUISINES } from "@/lib/options";

type Result = Restaurant & {
  eta_min: number;
  /** How many of its dishes this user can order. Missing from an older API. */
  safe_dishes?: number;
  dishes: { id: string; name: string; price: number; veg_type: VegType }[];
};
type Found = {
  restaurants: Result[];
  excluded_summary: { count: number; reasons: { reason: string; count: number }[] };
  warnings: string[];
};

/** What each filter sends to the search. */
const FILTERS = {
  price: { name: "Price", options: { "Under ₹150": { max_price: 150 }, "Under ₹250": { max_price: 250 }, "Under ₹400": { max_price: 400 } } },
  time: { name: "Time", options: { "Within 30 minutes": { max_eta_min: 30 }, "Within 45 minutes": { max_eta_min: 45 }, "Within 60 minutes": { max_eta_min: 60 } } },
  rating: { name: "Rating", options: { "4 stars and up": { min_rating: 4 }, "4.5 stars and up": { min_rating: 4.5 } } },
  spice: { name: "Spice", options: { Mild: { spice_max: 1 }, Medium: { spice_min: 2, spice_max: 3 }, Hot: { spice_min: 4 } } },
} satisfies Record<string, { name: string; options: Record<string, object> }>;
type Filter = keyof typeof FILTERS;

type Asked = { query: string; cuisine?: string; veg_only: boolean } & Partial<Record<Filter, string>>;
/** A dish that stands for each cuisine. None has meat, so that they suit everyone, but for the seafood. */
const CUISINE_DISH: Record<string, string> = {
  "South Indian": "Masala Dosa",
  "North Indian": "Paneer Butter Masala",
  Chinese: "Veg Hakka Noodles",
  "Street Food": "Pani Puri",
  Healthy: "Quinoa Salad",
  Seafood: "Fish Fry",
  Biryani: "Veg Dum Biryani",
  Desserts: "Gulab Jamun",
};

const NOTHING: Asked = { query: "", veg_only: false };
/** Kept while the page stays loaded, so that coming back from a menu shows the same search. Not in the address, because it may name an allergy. */
let lastAsked = NOTHING;

const inputOf = ({ query, cuisine, veg_only, ...filters }: Asked) =>
  Object.assign(
    { query, cuisine, veg_only },
    ...Object.entries(filters).map(([filter, option]) => (FILTERS[filter as Filter].options as Record<string, object>)[option ?? ""]),
  ) as object;

function whyNot(error: ApiError) {
  if (error.code !== "UNKNOWN_ALLERGEN") return error.message;
  const known = error.details.accepted!.join(", ").replaceAll("_", " ");
  return `We can’t check dishes for that allergy, so we didn’t search. We can check for: ${known}.`;
}

/** The home page of a user: restaurants that deliver to them, with dishes that are safe for them. Core decides both. */
export function Shop({ profile }: { profile: Profile }) {
  const [asked, setAsked] = useState(lastAsked);
  const [typed, setTyped] = useState(lastAsked.query);
  const [answer, setAnswer] = useState<{ found?: Found; error?: string }>();
  const [loading, setLoading] = useState(true);
  const box = useRef<HTMLInputElement>(null);
  const { city, address, diet, allergens } = profile;

  useEffect(() => {
    let current = true;
    setLoading(true);
    void callApi<Found>("POST", "/api/restaurants/search", inputOf(diet === "nonveg" ? asked : { ...asked, veg_only: false }))
      .then((found) => ({ found }), (error: ApiError) => ({ error: whyNot(error) }))
      .then((next) => {
        if (!current) return; // something else was asked since
        setAnswer(next);
        setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [asked, city, address, diet, allergens.join()]);

  // The header's search leads here from other pages.
  useEffect(() => {
    if (location.hash === `#${SEARCH_ID}`) box.current?.focus();
  }, []);

  function ask(change: Partial<Asked>) {
    lastAsked = { ...asked, query: typed.trim(), ...change };
    setTyped(lastAsked.query);
    setAsked(lastAsked);
  }
  function clear() {
    ask({ ...Object.fromEntries(Object.keys(asked).map((key) => [key, undefined])), ...NOTHING });
    box.current?.focus();
  }

  const isAsking = Object.values(asked).some(Boolean);
  const { found, error } = answer ?? {};
  return (
    <>
      <Page wide>
        <Ambient />
        <WelcomeCard profile={profile} />
        <h1 className="type-h1">What are you hungry for?</h1>
        <form
          role="search"
          className="mt-6 flex max-w-2xl gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            ask({});
          }}
        >
          <div className="relative flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={box}
              id={SEARCH_ID}
              type="search"
              enterKeyHint="search"
              aria-label="Search dishes and restaurants"
              placeholder="Something spicy, no peanuts"
              className="h-14 rounded-xl pl-12 shadow-1"
              value={typed}
              onChange={({ target }) => setTyped(target.value)}
            />
          </div>
          <Button type="submit" size="xl" className="rounded-xl px-6 max-sm:sr-only">
            Search
          </Button>
        </form>

        <div role="group" aria-label="Cuisines" className="row-scroll -mx-4 mt-6 gap-2 px-4 py-2 sm:-mx-6 sm:gap-4 sm:px-6 lg:gap-8">
          {CUISINES.map((cuisine) => {
            const on = asked.cuisine === cuisine;
            return (
              <button
                key={cuisine}
                type="button"
                aria-pressed={on}
                onClick={() => ask({ cuisine: on ? undefined : cuisine })}
                className="group type-small flex w-24 shrink-0 cursor-pointer flex-col items-center gap-2 rounded-lg p-1 font-semibold transition-transform active:scale-[0.97]"
              >
                <DishPhoto
                  name={CUISINE_DISH[cuisine]}
                  sizes="80px"
                  first
                  className={cn("size-20 rounded-full border-4 shadow-1 transition-[border-color,transform] duration-300 ease-spring group-hover:scale-105", on ? "border-primary" : "border-card")}
                />
                <span className={cn("rounded-full px-2", on && "bg-primary text-primary-foreground")}>{cuisine}</span>
              </button>
            );
          })}
        </div>

        <div role="group" aria-label="Filters" className="row-scroll -mx-4 mt-2 gap-2 px-4 py-2 sm:-mx-6 sm:flex-wrap sm:px-6">
          {diet === "nonveg" ? (
            <Chip pressed={asked.veg_only} onClick={() => ask({ veg_only: !asked.veg_only })}>
              <VegMark type="veg" /> Veg only
            </Chip>
          ) : (
            <LockedVeg egg={diet === "eggetarian"} />
          )}
          {Object.entries(FILTERS).map(([filter, { name, options }]) => {
            const on = asked[filter as Filter];
            return (
              <span key={filter} className="relative shrink-0">
                <select
                  aria-label={name}
                  value={on ?? ""}
                  onChange={({ target }) => ask({ [filter]: target.value || undefined })}
                  className={cn(
                    "field-sizing-content h-11 cursor-pointer appearance-none rounded-full border pr-10 pl-4 font-semibold transition-colors",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-input hover:bg-secondary",
                  )}
                >
                  <NativeSelectOption value="">Any {name.toLowerCase()}</NativeSelectOption>
                  {Object.keys(options).map((option) => (
                    <NativeSelectOption key={option}>{option}</NativeSelectOption>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" className={cn("pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2", on && "text-primary-foreground")} />
              </span>
            );
          })}
          {isAsking && (
            <Button variant="ghost" className="rounded-full" onClick={clear}>
              <X aria-hidden="true" /> Clear all
            </Button>
          )}
        </div>

        {!isAsking && <Ideas profile={profile} onShow={(query) => ask({ query })} />}

        <section aria-labelledby="results" aria-busy={loading} className="mt-10">
          <h2 id="results" className="type-h2">
            <span role="status">{loading ? (answer ? "Searching…" : "Finding restaurants near you…") : found ? titleOf(found.restaurants.length, city) : "No results"}</span>
          </h2>
          {error && (
            <div className="mt-4 max-w-xl space-y-3 rounded-lg bg-danger-soft p-4">
              <FieldError>{error}</FieldError>
              <Button variant="outline" onClick={() => (isAsking ? clear() : ask({}))}>
                {isAsking ? "Show all restaurants" : "Try again"}
              </Button>
            </div>
          )}
          {!answer && <Placeholder />}
          {found && (
            <div className={cn("transition-opacity duration-200", loading && "opacity-50")}>
              {found.warnings.map((warning) => (
                <p key={warning} className="mt-4 w-fit rounded-md bg-warn-soft px-4 py-3">
                  {warning}
                </p>
              ))}
              {found.excluded_summary.count > 0 && <LeftOut {...found.excluded_summary} />}
              {found.restaurants.length === 0 ? (
                <EmptyState
                  icon={SearchX}
                  title={found.excluded_summary.count > 0 ? "None of these is safe for you" : "Nothing matches all of that"}
                  actions={
                    <>
                      {isAsking && <Button onClick={clear}>Show all restaurants</Button>}
                      <Link href="/chat" className={buttonVariants({ variant: "outline" })}>
                        Ask Genie
                      </Link>
                    </>
                  }
                >
                  {found.excluded_summary.count > 0 ? "There are dishes like that, but each breaks your diet or allergies." : "Try fewer filters, another dish or a cuisine."}
                </EmptyState>
              ) : (
                <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {found.restaurants.map((restaurant, index) => (
                    <RestaurantCard key={restaurant.id} restaurant={restaurant} index={index} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
        <PhotoCredits />
      </Page>
      <CartBar />
    </>
  );
}

/** For someone whose profile already leaves out meat, "Veg only" would seem to do nothing. So this says why, on a tap as well as under the mouse. */
const LockedVeg = ({ egg }: { egg: boolean }) => (
  <Popover.Root>
    <Popover.Trigger openOnHover delay={150} className={cn(buttonVariants({ variant: "secondary" }), "rounded-full border-border")}>
      <VegMark type="veg" /> {egg ? "Veg and egg" : "Veg"} · from your profile <Lock aria-hidden="true" className="size-4 text-muted-foreground" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner sideOffset={8} align="start" collisionPadding={16} className="z-50">
        <Popover.Popup className="type-small glass glass-over max-w-72 animate-rise space-y-2 rounded-lg p-4 text-foreground">
          <Popover.Description>
            {egg ? "Dishes with meat or fish never show for you." : "Dishes with meat, fish or egg never show for you."} Your profile says so, so there is nothing to switch on here.
          </Popover.Description>
          <Link href="/profile" className="inline-flex min-h-6 items-center rounded-sm font-semibold text-link underline underline-offset-4">
            Change your profile
          </Link>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
);

/** What suits the hour, and what the user always has. They come together, in a place kept for them, so that the page below doesn't move. */
function Ideas({ profile, onShow }: { profile: Profile; onShow: (query: string) => void }) {
  const suggestion = useSuggestion(profile);
  const usual = useUsual(profile);
  if (suggestion === undefined || usual === undefined) return <Skeleton className="mt-6 h-48 rounded-xl" />;
  return (
    <div className="mt-6 grid gap-4 empty:hidden lg:grid-cols-2 lg:has-[>:only-child]:grid-cols-1">
      {suggestion && <SuggestionCard suggestion={suggestion} onShow={onShow} />}
      {usual && <UsualCard usual={usual} />}
    </div>
  );
}

const titleOf = (count: number, city: string) =>
  count === 0 ? `Nothing found in ${city}` : `${count} ${count === 1 ? "restaurant delivers" : "restaurants deliver"} to you in ${city}`;

const LeftOut = ({ count, reasons }: Found["excluded_summary"]) => (
  <details className="group mt-2">
    <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-sm pr-2 font-medium text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
      <ShieldCheck aria-hidden="true" className="size-5 text-success" />
      {count} {count === 1 ? "dish isn’t" : "dishes aren’t"} safe for you. See why
      <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
    </summary>
    <ul className="max-w-md animate-rise rounded-lg border bg-card p-4">
      {reasons.map(({ reason, count }) => (
        <li key={reason} className="flex gap-3">
          <span className="type-figure w-12 text-right">{count}</span> {reason}
        </li>
      ))}
    </ul>
  </details>
);

/** The whole card is a link to the menu, with one name for screen readers. */
const RestaurantCard = ({ restaurant: { id, name, cuisine, price_band, rating, eta_min, safe_dishes, dishes }, index }: { restaurant: Result; index: number }) => {
  const [large, ...small] = [...dishes.filter((dish) => photoOf(dish.name)), ...dishes.filter((dish) => !photoOf(dish.name))];
  return (
    <li style={{ "--i": index }} className="stagger">
      <Card className="group relative flex h-full flex-col overflow-hidden transition-[box-shadow,transform] duration-300 ease-out hover:-translate-y-1 hover:shadow-3">
        <div className="flex h-44 gap-0.5 overflow-hidden">
          <DishPhoto name={large?.name} sizes="280px" first={index < 3} className="h-full min-w-0 flex-2 rounded-none transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
          {small.length > 0 && (
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {small.slice(0, 2).map((dish) => (
                <DishPhoto key={dish.id} name={dish.name} sizes="140px" className="min-h-0 w-full flex-1 rounded-none" />
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h3 className="type-h3">
                <Link href={`/restaurants/${id}`} className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring">
                  {name}
                </Link>
              </h3>
              <Badge className="tabular-nums">
                <Star aria-hidden="true" className="fill-current text-star" />
                <span className="sr-only">Rated</span> {rating}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {cuisine} · <span aria-hidden="true">{"₹".repeat(price_band)}</span>
              <span className="sr-only">Price level {price_band} of 3</span>
            </p>
            <p className="type-caption mt-1">
              <Minutes value={eta_min} />
            </p>
          </div>
          <ul className="flex-1 space-y-1">
            {dishes.map((dish) => (
              <li key={dish.id} className="flex items-center gap-2">
                <VegMark type={dish.veg_type} />
                <span className="min-w-0 flex-1">{dish.name}</span>
                <span className="type-figure font-semibold">{rupees(dish.price)}</span>
              </li>
            ))}
          </ul>
          {safe_dishes !== undefined && (
            <p className="type-small flex items-center gap-2 border-t pt-3 font-semibold text-success">
              <ShieldCheck aria-hidden="true" className="size-4" /> {safe_dishes} safe {safe_dishes === 1 ? "dish" : "dishes"} for you
            </p>
          )}
        </div>
      </Card>
    </li>
  );
};

/** As high as the cards that take its place, so that nothing jumps. */
export const Placeholder = () => (
  <Loading label="One moment…" className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
    {[0, 1, 2, 3, 4, 5].map((card) => (
      <Card key={card} className="space-y-4 overflow-hidden pb-6">
        <Skeleton className="h-44 rounded-none" />
        <Skeleton className="mx-4 h-6 w-1/2" />
        <Skeleton className="mx-4 h-4 w-3/4" />
        <Skeleton className="mx-4 h-4 w-2/3" />
        <Skeleton className="mx-4 h-4 w-3/5" />
      </Card>
    ))}
  </Loading>
);
