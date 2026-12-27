"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CartBar, useCart } from "@/components/cart";
import { Dialog } from "@/components/dialog";
import { DishPhoto, PhotoCredits } from "@/components/dish-photo";
import { StartGroup } from "@/components/start-group";
import { Minutes, Rating, type Restaurant, RestaurantFacts } from "@/components/restaurant-facts";
import { Member } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { VegMark, type VegType } from "@/components/veg-mark";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { type Cart, refusalOf, rupees } from "@/lib/cart";
import { baseOf, sizeOf } from "@/lib/dishes";
import { cn } from "cn";

export type Dish = {
  id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  rating: number;
  blocked_reason?: string;
  eta_min: number;
};
export type Menu = { restaurant: Restaurant & { is_open: boolean }; dishes: Dish[] };

/** One entry per dish with all its versions, cheapest first (D75). What the user can't have comes last. */
export const cardsOf = (dishes: Dish[]) =>
  [...Map.groupBy(dishes, ({ name }) => baseOf(name)).values()]
    .map((versions) => versions.toSorted((a, b) => a.price - b.price))
    .sort(([a], [b]) => Number(Boolean(a!.blocked_reason)) - Number(Boolean(b!.blocked_reason)));

export const MenuPage = ({ id }: { id: string }) => <Member>{(profile) => <MenuOf id={id} profile={profile} />}</Member>;

function MenuOf({ id, profile }: { id: string; profile: Profile }) {
  const { cart, setCart, refresh } = useCart();
  const [menu, setMenu] = useState<Menu>();
  const [problem, setProblem] = useState<ApiError>();
  const [adding, setAdding] = useState<string>();
  const [refused, setRefused] = useState<{ dish: string; why: string }>();
  /** A dish from here, while the cart holds another restaurant's food. */
  const [replacing, setReplacing] = useState<{ dish: Dish; old: { restaurant: string; dishes: string } }>();

  const calls = useRef(0);
  const load = useCallback(async () => {
    const call = ++calls.current;
    const latest = () => call === calls.current; // an older answer may not know of a new allergy
    setProblem(undefined);
    await callApi<Menu>("GET", `/api/restaurants/${encodeURIComponent(id)}/menu`).then(
      (next) => latest() && setMenu(next),
      (thrown: ApiError) => latest() && setProblem(thrown),
    );
  }, [id]);
  // What is safe also depends on the allergies said in chat, which are on the cart.
  const { city, address, diet, allergens } = profile;
  useEffect(() => void load(), [load, city, address, diet, allergens.join(), cart?.exclusions?.join()]);

  async function add(dish: Dish, replace_cart = false) {
    if (adding) return;
    setAdding(dish.id);
    setRefused(undefined);
    setReplacing(undefined);
    try {
      // A new cart starts without the old one's allergies, unless they are sent again.
      setCart(await callApi<Cart>("POST", "/api/cart/items", { dish_id: dish.id, replace_cart, exclude_allergens: cart?.exclusions }));
    } catch (thrown) {
      const { code, details } = thrown as ApiError;
      if (code === "DIFFERENT_RESTAURANT") setReplacing({ dish, old: details.cart! });
      else {
        setRefused({ dish: dish.id, why: refusalOf(thrown as ApiError, dish.name) });
        void refresh(); // it may have changed elsewhere, or have been too late to answer
        if (code?.endsWith("_BLOCKED") || code === "RESTAURANT_CLOSED") void load();
      }
    }
    setAdding(undefined);
  }

  if (!menu) {
    return (
      <main className="mx-auto w-full max-w-4xl space-y-4 px-4 py-10 sm:px-6">
        {!problem && <p role="status">Opening the menu…</p>}
        {problem && (
          <>
            <FieldError>{problem.code === "RESTAURANT_NOT_FOUND" ? "We couldn’t find that restaurant." : problem.message}</FieldError>
            <div className="flex gap-2">
              {problem.code !== "RESTAURANT_NOT_FOUND" && <Button onClick={() => void load()}>Try again</Button>}
              <Link href="/" className={buttonVariants({ variant: "outline" })}>
                See all restaurants
              </Link>
            </div>
          </>
        )}
      </main>
    );
  }

  const { restaurant, dishes } = menu;
  return (
    <>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-3 pb-10 sm:px-6 sm:pt-6">
        <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg pr-2 font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring">
          <ArrowLeft aria-hidden="true" className="size-4" /> All restaurants
        </Link>
        <h1 className="mt-1 text-4xl leading-none font-extrabold sm:text-6xl">{restaurant.name}</h1>
        <div className="mt-2 border-b-4 border-primary pb-3">
          <RestaurantFacts restaurant={restaurant} />
        </div>
        {restaurant.is_open && <StartGroup restaurant_id={restaurant.id} />}
        {!restaurant.is_open && (
          <p className="mt-4 rounded-lg bg-highlight/45 px-3 py-2 font-semibold">{restaurant.name} isn’t taking orders now. You can still read its menu.</p>
        )}
        {restaurant.city !== city && (
          <p className="mt-4 rounded-lg bg-highlight/45 px-3 py-2">
            {restaurant.name} is in {restaurant.city}, and you are in {city}, so delivery takes far longer.
          </p>
        )}
        <ul>
          {cardsOf(dishes).map((versions) => (
            <DishCard
              key={baseOf(versions[0]!.name)}
              versions={versions}
              inCart={(dish) => cart?.lines.find(({ dish_id }) => dish_id === dish.id)?.quantity ?? 0}
              canOrder={restaurant.is_open}
              adding={adding}
              refused={refused}
              onAdd={(dish) => void add(dish)}
            />
          ))}
        </ul>
        <PhotoCredits />
      </main>
      <CartBar />
      <Dialog title="Start a new cart?" open={replacing !== undefined} onClose={() => setReplacing(undefined)}>
        <p className="text-lg">
          An order comes from one restaurant. Adding {replacing?.dish.name} removes {replacing?.old.dishes} from {replacing?.old.restaurant}.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => void add(replacing!.dish, true)}>Start a new cart</Button>
          <Button variant="outline" onClick={() => setReplacing(undefined)}>
            Keep my cart
          </Button>
        </div>
      </Dialog>
    </>
  );
}

type DishCardProps = {
  versions: Dish[];
  inCart: (dish: Dish) => number;
  /** Which cart that is. */
  where?: string;
  canOrder: boolean;
  adding: string | undefined;
  refused: { dish: string; why: string } | undefined;
  onAdd: (dish: Dish) => void;
};

/** Versions of a dish never differ in what is in it, so that is said once. */
export function DishCard({ versions, inCart, where = "in cart", canOrder, adding, refused, onAdd }: DishCardProps) {
  const { name, veg_type, jain_friendly, allergens, blocked_reason } = versions[0]!;
  return (
    <li className="border-b py-6 last:border-b-0">
      <div className="flex items-start gap-4 sm:gap-5">
        <DishPhoto name={name} className={cn("size-24 sm:size-32", blocked_reason && "opacity-60 grayscale")} />
        <div className="min-w-0">
          <h2 className="text-2xl leading-tight font-bold sm:text-3xl">
            <span className={blocked_reason ? "strike struck text-muted-foreground" : undefined}>{baseOf(name)}</span>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-muted-foreground">
            <VegMark type={veg_type} withName />
            {jain_friendly && <span>Jain</span>}
            <span>{allergens.length > 0 ? `Contains ${allergens.join(", ").replaceAll("_", " ")}` : "No listed allergens"}</span>
          </p>
          {blocked_reason && <p className="mt-1 font-semibold">Not for you: {blocked_reason}</p>}
        </div>
      </div>
      <ul className={cn("mt-2", blocked_reason && "**:text-muted-foreground")}>
        {versions.map((dish) => (
          <li key={dish.id} className="py-1.5">
            <div className="flex items-center gap-3">
              <div className="grid min-w-0 flex-1 gap-x-6 sm:grid-cols-[7rem_4.5rem_minmax(0,1fr)] sm:items-center">
                <p className="flex gap-3 text-lg font-semibold sm:contents">
                  <span>{sizeOf(dish.name)}</span>
                  <span className="tabular-nums">{rupees(dish.price)}</span>
                  {inCart(dish) > 0 && <span className="text-primary sm:hidden">{inCart(dish)} {where}</span>}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                  <Rating value={dish.rating} />
                  <Minutes value={dish.eta_min} />
                  <span>Spice {dish.spice_level} of 5</span>
                </p>
              </div>
              {inCart(dish) > 0 && <span className="shrink-0 font-semibold text-primary max-sm:hidden">{inCart(dish)} {where}</span>}
              {!blocked_reason && canOrder && (
                <Button variant="secondary" aria-label={`Add ${baseOf(dish.name)}, ${sizeOf(dish.name)}, ${rupees(dish.price)}`} disabled={adding === dish.id} focusableWhenDisabled onClick={() => onAdd(dish)}>
                  Add
                </Button>
              )}
            </div>
            {refused?.dish === dish.id && <FieldError className="pt-1">{refused.why}</FieldError>}
          </li>
        ))}
      </ul>
    </li>
  );
}
