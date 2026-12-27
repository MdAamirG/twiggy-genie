"use client";

import { cn } from "cn";
import { ArrowLeft, Plus, ShieldX, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CartBar, useCart } from "@/components/cart";
import { Stepper } from "@/components/cart-panel";
import { Dialog } from "@/components/dialog";
import { DishPhoto, PhotoCredits } from "@/components/dish-photo";
import { StartGroup } from "@/components/start-group";
import { Minutes, Rating, type Restaurant, RestaurantFacts } from "@/components/restaurant-facts";
import { Member } from "@/components/session";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Ambient, Card, EmptyState, Loading, Page, Skeleton } from "@/components/ui/surface";
import { Spice, VegMark, type VegType } from "@/components/veg-mark";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { type Cart, refusalOf, rupees } from "@/lib/cart";
import { baseOf, sizeOf, sizesOf } from "@/lib/dishes";
import { flyToCart } from "@/lib/fly";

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
  // A link to a part of the menu, which wasn't there yet when the page opened.
  const isOpen = menu !== undefined;
  useEffect(() => {
    if (isOpen && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [isOpen]);
  // What is safe also depends on the allergies said in chat, which are on the cart.
  const { city, address, diet, allergens } = profile;
  useEffect(() => void load(), [load, city, address, diet, allergens.join(), cart?.exclusions?.join()]);

  /** Sets how many of a dish are in the cart. */
  async function set(dish: Dish, quantity: number, replace_cart = false) {
    if (adding) return;
    setAdding(dish.id);
    setRefused(undefined);
    setReplacing(undefined);
    try {
      // A new cart starts without the old one's allergies, unless they are sent again.
      setCart(await callApi<Cart>("POST", "/api/cart/items", { dish_id: dish.id, mode: "set", quantity, replace_cart, exclude_allergens: cart?.exclusions }));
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
      <Page>
        {problem ? (
          <EmptyState
            icon={UtensilsCrossed}
            title={problem.code === "RESTAURANT_NOT_FOUND" ? "We couldn’t find that restaurant" : "The menu didn’t open"}
            actions={
              <>
                {problem.code !== "RESTAURANT_NOT_FOUND" && <Button onClick={() => void load()}>Try again</Button>}
                <Link href="/" className={buttonVariants({ variant: "outline" })}>
                  See all restaurants
                </Link>
              </>
            }
          >
            {problem.code !== "RESTAURANT_NOT_FOUND" && problem.message}
          </EmptyState>
        ) : (
          <Loading label="Opening the menu…" className="space-y-4">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="h-6 w-1/2" />
            <DishPlaceholders />
          </Loading>
        )}
      </Page>
    );
  }

  const { restaurant, dishes } = menu;
  return (
    <>
      <Page>
        <Ambient />
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-sm pr-2 font-semibold text-link hover:underline">
          <ArrowLeft aria-hidden="true" className="size-4" /> All restaurants
        </Link>
        <div className="mt-2 space-y-4">
          <div className="space-y-2">
            <h1 className="type-h1">{restaurant.name}</h1>
            <RestaurantFacts restaurant={restaurant} />
          </div>
          {restaurant.is_open && <StartGroup restaurant_id={restaurant.id} />}
          {!restaurant.is_open && <p className="w-fit rounded-md bg-warn-soft px-4 py-3 font-semibold">{restaurant.name} isn’t taking orders now. You can still read its menu.</p>}
          {restaurant.city !== city && (
            <p className="w-fit rounded-md bg-warn-soft px-4 py-3">
              {restaurant.name} is in {restaurant.city}, and you are in {city}, so delivery takes far longer.
            </p>
          )}
        </div>
        <DishList
          dishes={dishes}
          inCart={(dish) => cart?.lines.find(({ dish_id }) => dish_id === dish.id)?.quantity ?? 0}
          canOrder={restaurant.is_open}
          adding={adding}
          refused={refused}
          onSet={(dish, quantity) => void set(dish, quantity)}
        />
        <PhotoCredits />
      </Page>
      <CartBar />
      <Dialog title="Start a new cart?" open={replacing !== undefined} onClose={() => setReplacing(undefined)}>
        <p>
          An order comes from one restaurant. Adding {replacing?.dish.name} removes {replacing?.old.dishes} from {replacing?.old.restaurant}.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={() => void set(replacing!.dish, 1, true)}>Start a new cart</Button>
          <Button variant="outline" onClick={() => setReplacing(undefined)}>
            Keep my cart
          </Button>
        </div>
      </Dialog>
    </>
  );
}

type DishListProps = {
  /** The food goes to someone else, so the time to this person's own address says nothing. */
  elsewhere?: boolean;
  dishes: Dish[];
  /** How many of a dish this user has. */
  inCart: (dish: Dish) => number;
  canOrder: boolean;
  adding: string | undefined;
  refused: { dish: string; why: string } | undefined;
  onSet: (dish: Dish, quantity: number) => void;
};

const SECTIONS = [
  { id: "veg", name: "Vegetarian" },
  { id: "egg", name: "With egg" },
  { id: "nonveg", name: "Non-vegetarian" },
  { id: "blocked", name: "Not for you" },
];
const sectionOf = ({ blocked_reason, veg_type }: Dish) => (blocked_reason ? "blocked" : veg_type);

/** A menu in sections, with links to them. */
export function DishList({ dishes, ...card }: DishListProps) {
  const cards = cardsOf(dishes);
  const sections = SECTIONS.map((section) => ({ ...section, cards: cards.filter(([first]) => sectionOf(first!) === section.id) })).filter(({ cards }) => cards.length > 0);
  return (
    <>
      <nav aria-label="Menu sections" className="row-scroll glass mt-6 w-fit max-w-full gap-1 rounded-full p-1">
        {sections.map(({ id, name, cards }) => (
          <a key={id} href={`#${id}`} className="type-small flex h-11 shrink-0 items-center gap-2 rounded-full px-4 font-semibold transition-colors hover:bg-secondary">
            {id === "blocked" ? <ShieldX aria-hidden="true" className="size-4 text-danger" /> : <VegMark type={id as VegType} />}
            {name}
            <span className="font-medium text-muted-foreground tabular-nums">{cards.length}</span>
          </a>
        ))}
      </nav>
      {sections.map(({ id, name, cards }) => (
        <section key={id} aria-labelledby={id} className="mt-8">
          <h2 id={id} tabIndex={-1} className="type-h2 scroll-mt-24">
            {name}
          </h2>
          {id === "blocked" && <p className="mt-1 text-muted-foreground">Twiggy won’t put these in your cart, whoever asks.</p>}
          <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-6">
            {cards.map((versions, index) => (
              <DishCard key={baseOf(versions[0]!.name)} versions={versions} index={index} {...card} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Versions of a dish never differ in what is in it, so that is said once. A size is chosen first, then added. */
function DishCard({ versions, index, inCart, canOrder, adding, refused, elsewhere, onSet }: Omit<DishListProps, "dishes"> & { versions: Dish[]; index: number }) {
  const [chosen, setChosen] = useState(() => (versions.find((dish) => inCart(dish) > 0) ?? versions[0]!).id);
  const dish = versions.find(({ id }) => id === chosen) ?? versions[0]!;
  const { name, veg_type, jain_friendly, allergens, blocked_reason } = dish;
  const base = baseOf(name);
  const quantity = inCart(dish);
  const sizes = sizesOf(versions, (version) => version.id === dish.id || inCart(version) > 0);
  const hasSizes = sizes.length > 1 && !blocked_reason;
  const photo = useRef<HTMLLIElement>(null);
  const others = versions.filter((version) => version.id !== dish.id && inCart(version) > 0);
  function add() {
    onSet(dish, 1);
    flyToCart(photo.current?.querySelector("img"));
  }
  return (
    <li ref={photo} style={{ "--i": index }} className="stagger">
      <Card className={cn("relative flex h-full flex-col overflow-hidden", blocked_reason && "shadow-none")}>
        <div className="relative">
          <DishPhoto name={name} sizes="(max-width: 640px) 100vw, 320px" first={index < 3 && !blocked_reason} className={cn("h-48 w-full rounded-none", blocked_reason && "opacity-45 grayscale")} />
          {blocked_reason && (
            <Badge tone="photo" className="type-small absolute top-3 left-3 px-3 text-danger">
              <ShieldX aria-hidden="true" className="size-4" /> Not for you: {blocked_reason}
            </Badge>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="space-y-1">
            <h3 className="type-h3">
              {blocked_reason ? (
                // The whole card, which looks like something to order, answers a tap.
                <button
                  type="button"
                  className="cursor-pointer rounded-sm text-left after:absolute after:inset-0 after:rounded-lg"
                  onClick={() => toast(`${base} isn’t for you`, { id: "blocked", icon: <ShieldX aria-hidden="true" className="size-5 text-danger" />, description: `${blocked_reason} We won’t add it to your cart.` })}
                >
                  <span className="strike struck text-muted-foreground">{base}</span>
                </button>
              ) : (
                base
              )}
            </h3>
            <p className="type-small flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
              <VegMark type={veg_type} withName />
              {jain_friendly && <span>Jain</span>}
              <Spice level={dish.spice_level} />
              <Rating value={dish.rating} />
            </p>
            {!elsewhere && (
              <p className="type-caption">
                <Minutes value={dish.eta_min} />
              </p>
            )}
          </div>
          <ul aria-label="Allergens" className="flex flex-wrap gap-1">
            {allergens.length === 0 && (
              <li>
                <Badge>No listed allergens</Badge>
              </li>
            )}
            {allergens.map((allergen) => (
              <li key={allergen}>
                <Badge tone={blocked_reason?.includes(allergen.replaceAll("_", " ")) ? "danger" : "neutral"}>Contains {allergen.replaceAll("_", " ")}</Badge>
              </li>
            ))}
          </ul>
          <div className="mt-auto space-y-3 pt-1">
            {/* It says the price too, so that is not said again below. */}
            {hasSizes && (
              <NativeSelect aria-label={`Size of ${base}`} value={dish.id} onChange={({ target }) => setChosen(target.value)} className="w-full font-semibold tabular-nums">
                {sizes.map(({ version, label }) => (
                  <NativeSelectOption key={version.id} value={version.id}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
            <div className="flex min-h-11 items-center justify-between gap-3">
              {hasSizes ? (
                <span className="type-small text-muted-foreground">{quantity > 0 ? "In your cart" : `${sizes.length} to choose from`}</span>
              ) : (
                <span className={cn("type-figure text-xl", blocked_reason && "text-muted-foreground")}>{rupees(dish.price)}</span>
              )}
              {!blocked_reason &&
                canOrder &&
                (quantity > 0 ? (
                  <Stepper name={`${base}, ${sizeOf(name)}`} quantity={quantity} busy={adding !== undefined} onSet={(next) => onSet(dish, next)} />
                ) : (
                  <Button aria-label={`Add ${base}, ${sizeOf(name)}, ${rupees(dish.price)}`} loading={adding === dish.id} onClick={add}>
                    <Plus aria-hidden="true" /> Add
                  </Button>
                ))}
            </div>
            {others.length > 0 && <p className="type-small text-muted-foreground">Also yours: {others.map((version) => `${inCart(version)} × ${sizeOf(version.name)}`).join(", ")}</p>}
            {refused?.dish === dish.id && <FieldError className="type-small">{refused.why}</FieldError>}
          </div>
        </div>
      </Card>
    </li>
  );
}

export const DishPlaceholders = () => (
  <div className="grid gap-6 pt-8 sm:grid-cols-2 lg:grid-cols-3">
    {[0, 1, 2, 3, 4, 5].map((card) => (
      <Card key={card} className="space-y-4 overflow-hidden pb-6">
        <Skeleton className="h-48 rounded-none" />
        <Skeleton className="mx-4 h-6 w-1/2" />
        <Skeleton className="mx-4 h-4 w-3/4" />
        <Skeleton className="mx-4 h-11 w-1/3" />
      </Card>
    ))}
  </div>
);
