"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CartBar } from "@/components/cart";
import { DishPhoto, PhotoCredits } from "@/components/dish-photo";
import { type Restaurant, RestaurantFacts } from "@/components/restaurant-facts";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SuggestionCard } from "@/components/suggestion";
import { UsualCard } from "@/components/usual";
import { VegMark, type VegType } from "@/components/veg-mark";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { rupees } from "@/lib/cart";
import { photoOf } from "@/lib/dishes";
import { CUISINES } from "@/lib/options";

type Result = Restaurant & {
  eta_min: number;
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
    void callApi<Found>("POST", "/api/restaurants/search", inputOf(asked))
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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <h1 className="text-4xl leading-none font-extrabold sm:text-5xl">What are you hungry for?</h1>
        <form
          role="search"
          className="mt-5 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            ask({});
          }}
        >
          <Input ref={box} type="search" enterKeyHint="search" aria-label="Search dishes and restaurants" placeholder="Something spicy, no peanuts" value={typed} onChange={({ target }) => setTyped(target.value)} />
          <Button type="submit" className="h-12 px-4 sm:px-6">
            <Search aria-hidden="true" className="size-5 sm:hidden" />
            <span className="max-sm:sr-only">Search</span>
          </Button>
        </form>

        <Scroller label="Cuisines" className="mt-4">
          {CUISINES.map((cuisine) => (
            <Button
              key={cuisine}
              variant={asked.cuisine === cuisine ? "default" : "secondary"}
              aria-pressed={asked.cuisine === cuisine}
              onClick={() => ask({ cuisine: asked.cuisine === cuisine ? undefined : cuisine })}
            >
              {cuisine}
            </Button>
          ))}
        </Scroller>
        <Scroller label="Filters" className="mt-2">
          <label className="flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-input bg-card px-3 has-focus-visible:ring-3 has-focus-visible:ring-ring">
            <input type="checkbox" className="size-4.5 accent-primary outline-none" checked={asked.veg_only} onChange={({ target }) => ask({ veg_only: target.checked })} />
            Veg only
          </label>
          {Object.entries(FILTERS).map(([filter, { name, options }]) => (
            <NativeSelect key={filter} className="shrink-0" aria-label={name} value={asked[filter as Filter] ?? ""} onChange={({ target }) => ask({ [filter]: target.value || undefined })}>
              <NativeSelectOption value="">Any {name.toLowerCase()}</NativeSelectOption>
              {Object.keys(options).map((option) => (
                <NativeSelectOption key={option}>{option}</NativeSelectOption>
              ))}
            </NativeSelect>
          ))}
          {isAsking && (
            <Button variant="link" className="h-12 px-2" onClick={clear}>
              Clear all
            </Button>
          )}
        </Scroller>

        {!isAsking && (
          <>
            <SuggestionCard profile={profile} onShow={(query) => ask({ query })} />
            <UsualCard profile={profile} />
          </>
        )}

        <section aria-labelledby="results" aria-busy={loading} className="mt-8">
          <h2 id="results" className="border-b-4 border-primary pb-1 text-2xl font-bold">
            <span role="status">{loading ? (answer ? "Searching…" : "One moment…") : found ? titleOf(found.restaurants.length, city) : "No results"}</span>
          </h2>
          {error && <FieldError className="py-4">{error}</FieldError>}
          {found && (
            <div className={loading ? "opacity-60" : undefined}>
              {found.warnings.map((warning) => (
                <p key={warning} className="mt-3 rounded-lg bg-highlight/45 px-3 py-2">
                  {warning}
                </p>
              ))}
              {found.excluded_summary.count > 0 && <LeftOut {...found.excluded_summary} />}
              {found.restaurants.length === 0 ? (
                <div className="space-y-4 py-6">
                  <p className="max-w-[52ch] text-lg">
                    {found.excluded_summary.count > 0
                      ? "There are dishes like that, but none of them is safe for you."
                      : "Nothing here matches all of that. Try fewer filters, another dish or a cuisine."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {isAsking && <Button onClick={clear}>Show all restaurants</Button>}
                    <Link href="/chat" className={buttonVariants({ variant: "outline" })}>
                      Ask Genie
                    </Link>
                  </div>
                </div>
              ) : (
                <ul className="grid gap-x-12 md:grid-cols-2">
                  {found.restaurants.map((restaurant) => (
                    <RestaurantRow key={restaurant.id} {...restaurant} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
        <PhotoCredits />
      </main>
      <CartBar />
    </>
  );
}

const titleOf = (count: number, city: string) =>
  count === 0 ? `Nothing found in ${city}` : `${count} ${count === 1 ? "restaurant delivers" : "restaurants deliver"} to you in ${city}`;

/** One line that scrolls sideways on a phone. The padding leaves room for the focus rings. */
const Scroller = ({ label, className, children }: { label: string; className: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className={`-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-1 sm:flex-wrap sm:px-1 ${className}`}>
    {children}
  </div>
);

const LeftOut = ({ count, reasons }: Found["excluded_summary"]) => (
  <details className="mt-1">
    <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-lg pr-2 font-medium text-primary underline decoration-1 underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">
      {count} {count === 1 ? "dish isn’t" : "dishes aren’t"} safe for you. See why
    </summary>
    <ul className="pb-3">
      {reasons.map(({ reason, count }) => (
        <li key={reason} className="flex gap-3">
          <span className="w-10 text-right font-semibold tabular-nums">{count}</span> {reason}
        </li>
      ))}
    </ul>
  </details>
);

const RestaurantRow = (restaurant: Result) => (
  <li className="relative border-b py-5 hover:border-primary">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h3 className="text-2xl leading-tight font-bold">
          <Link href={`/restaurants/${restaurant.id}`} className="outline-none after:absolute after:inset-x-0 after:inset-y-1 after:rounded-lg hover:underline hover:decoration-2 hover:underline-offset-4 focus-visible:after:ring-3 focus-visible:after:ring-ring">
            {restaurant.name}
          </Link>
        </h3>
        <RestaurantFacts restaurant={restaurant} eta_min={restaurant.eta_min} />
      </div>
      {/* Of the first dish listed that has one. */}
      <DishPhoto name={(restaurant.dishes.find(({ name }) => photoOf(name)) ?? restaurant.dishes[0])?.name} className="size-20" />
    </div>
    <ul className="mt-2.5 space-y-1">
      {restaurant.dishes.map((dish) => (
        <li key={dish.id} className="flex items-center gap-2">
          <VegMark type={dish.veg_type} />
          <span className="min-w-0 flex-1">{dish.name}</span>
          <span className="tabular-nums">{rupees(dish.price)}</span>
        </li>
      ))}
    </ul>
  </li>
);
