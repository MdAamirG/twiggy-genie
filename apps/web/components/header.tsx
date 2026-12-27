"use client";

import { ChevronDown, House, MapPin, ReceiptText, Search, ShoppingBag, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { useAddressForm } from "@/components/address";
import { useCart } from "@/components/cart";
import { Lamp } from "@/components/logo";
import { useSession } from "@/components/session";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { CART_TARGET } from "@/lib/fly";
import { cn } from "cn";

type Icon = (props: ComponentProps<"svg">) => ReactNode;
const GENIE = { href: "/chat", label: "Genie", icon: Lamp };
const ORDERS = { href: "/orders", label: "Orders", icon: ReceiptText };
const PROFILE = { href: "/profile", label: "Profile", icon: UserRound };
const TABS = [{ href: "/", label: "Shop", icon: House }, GENIE, ORDERS, PROFILE];

/** The menu and checkout belong to the shop. */
const useIsCurrent = () => {
  const path = usePathname();
  return (href: string) => (href === "/" ? path === "/" || path.startsWith("/restaurants") : path.startsWith(href));
};

/** The search box is on the shop's page. From elsewhere, this goes there first. */
export const SEARCH_ID = "search";
function useSearchBox() {
  const router = useRouter();
  return () => {
    const box = document.getElementById(SEARCH_ID);
    if (box) box.focus();
    else router.push(`/#${SEARCH_ID}`);
  };
}

export function Header() {
  const { profile } = useSession();
  const openAddress = useAddressForm();
  const openSearch = useSearchBox();
  const isHome = usePathname() === "/"; // it has the box itself
  const { cart, openCart } = useCart();
  const items = cart?.lines.reduce((sum, { quantity }) => sum + quantity, 0) ?? 0;

  return (
    <header className="glass sticky top-0 z-40 border-0! border-b!">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-1 px-4 sm:gap-2 sm:px-6">
        <Link href="/" aria-label="Twiggy, home" className="mr-1 flex h-11 shrink-0 items-center gap-2 rounded-sm text-link">
          <Lamp className="h-8" />
          <span className={cn("type-h2", profile ? "max-md:hidden" : "max-sm:text-[1.375rem]")}>Twiggy</span>
        </Link>
        {profile && (
          <Button variant="ghost" className="min-w-0 shrink justify-start px-2 font-normal" onClick={openAddress}>
            <MapPin aria-hidden="true" className="text-(--twig)" />
            <span className="min-w-0 text-left leading-tight">
              <span className="type-caption block text-muted-foreground">{profile.address ? "Delivering to" : "Add your address in"}</span>
              <span className="block max-w-56 truncate font-semibold">{profile.address ?? profile.city}</span>
            </span>
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
          </Button>
        )}
        {profile && !isHome && (
          <button
            type="button"
            aria-label="Search dishes and restaurants"
            onClick={openSearch}
            className="hidden size-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border bg-card/60 text-muted-foreground transition-colors hover:border-input hover:text-foreground sm:flex lg:mx-2 lg:w-auto lg:max-w-80 lg:min-w-0 lg:flex-1 lg:shrink lg:justify-start lg:px-4"
          >
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate max-lg:hidden">Search dishes and restaurants</span>
          </button>
        )}
        <nav aria-label="Main" className="ml-auto flex items-center gap-1">
          {profile && [GENIE, ORDERS].map((page) => <NavLink key={page.href} {...page} />)}
          {profile === null && (
            <Link href="/login" className={buttonVariants({ variant: "ghost", className: "max-sm:px-2" })}>
              Log in
            </Link>
          )}
          <ThemeToggle />
          {profile && (
            <>
              <Button variant="ghost" size="icon" className="relative" aria-haspopup="dialog" aria-label={items > 0 ? `Cart, ${items} ${items === 1 ? "item" : "items"}` : "Cart"} onClick={openCart} {...{ [CART_TARGET]: "" }}>
                <ShoppingBag aria-hidden="true" />
                {items > 0 && (
                  // A new number is a new element, so it pops.
                  <span key={items} className="type-caption absolute top-0 right-0 grid h-5 min-w-5 animate-pop place-items-center rounded-full bg-primary px-1 font-bold text-primary-foreground tabular-nums">
                    {items}
                  </span>
                )}
              </Button>
              <NavLink {...PROFILE} iconOnly />
            </>
          )}
          {profile === null && (
            <Link href="/start" className={buttonVariants({ className: "max-sm:px-2.5" })}>
              Quick start
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function NavLink({ href, label, icon: Icon, iconOnly }: { href: string; label: string; icon: Icon; iconOnly?: boolean }) {
  const current = useIsCurrent()(href);
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      aria-label={iconOnly ? label : undefined}
      className={buttonVariants({ variant: current ? "secondary" : "ghost", size: iconOnly ? "icon" : "default", className: "max-sm:hidden" })}
    >
      <Icon aria-hidden="true" className="size-5" />
      {!iconOnly && label}
    </Link>
  );
}

/** The pages, within reach of a thumb. Only on phones. */
export function TabBar() {
  const { profile } = useSession();
  const isCurrent = useIsCurrent();
  if (!profile) return null;
  return (
    <nav aria-label="Pages" className="glass sticky bottom-0 z-40 border-0! border-t! pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-4 px-2">
        {TABS.map(({ href, label, icon: Icon }) => {
          const current = isCurrent(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn("type-caption flex h-16 flex-col items-center justify-center gap-1 rounded-md font-semibold transition-colors", current ? "text-link" : "text-muted-foreground")}
              >
                <span className={cn("grid h-8 w-12 place-items-center rounded-full transition-colors", current && "bg-secondary")}>
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
