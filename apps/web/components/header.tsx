"use client";

import { ChevronDown, LogOut, MapPin, MessageCircle, ReceiptText, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentProps, useState } from "react";
import { useAddressForm } from "@/components/address";
import { useCart } from "@/components/cart";
import { Lamp } from "@/components/logo";
import { useSession } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";

/** On a phone, a small label under the icon. */
const ITEM = "px-3 max-sm:h-12 max-sm:flex-col max-sm:min-w-11 max-sm:gap-0.5 max-sm:px-1.5 max-sm:text-xs";
const PAGES = [
  { href: "/chat", label: "Genie", icon: MessageCircle },
  { href: "/orders", label: "Orders", icon: ReceiptText },
];

export function Header() {
  const { profile, logOut } = useSession();
  const openAddress = useAddressForm();
  const { cart, openCart } = useCart();
  const items = cart?.lines.reduce((sum, { quantity }) => sum + quantity, 0);
  const [error, setError] = useState<string>();

  async function leave() {
    try {
      await logOut();
    } catch (thrown) {
      setError(`You are still logged in. ${(thrown as Error).message}`);
    }
  }

  return (
    <header className="border-b bg-card sm:sticky sm:top-0 sm:z-40">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-1 px-4 py-2 sm:gap-x-4 sm:px-6">
        <Link href="/" className="flex h-11 items-center gap-2 rounded-lg font-display text-2xl leading-none font-bold text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring">
          <Lamp className="h-7" />
          Twiggy
        </Link>
        {profile && (
          <div className="order-last flex min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0">
            <Button variant="ghost" className="-mx-2 min-w-0 shrink justify-start px-2 text-muted-foreground sm:mx-0" onClick={openAddress}>
              <MapPin aria-hidden="true" className="size-4" />
              <span className="truncate">
                {profile.address ? "Delivering to " : "Add your address in "}
                <span className="font-semibold text-foreground">{profile.address ?? profile.city}</span>
              </span>
              <ChevronDown aria-hidden="true" className="size-4" />
            </Button>
          </div>
        )}
        <nav aria-label="Main" className="ml-auto flex items-center sm:gap-1">
          {profile && (
            <>
              {PAGES.map((page) => (
                <NavLink key={page.href} {...page} />
              ))}
              <Button variant="ghost" className={ITEM} aria-haspopup="dialog" onClick={openCart}>
                <ShoppingBag aria-hidden="true" className="size-5" />
                <span>
                  Cart{items ? <span className="tabular-nums"> ({items})</span> : null}
                </span>
              </Button>
              <Button variant="ghost" className={ITEM} onClick={() => void leave()}>
                <LogOut aria-hidden="true" className="size-5 sm:hidden" />
                Log out
              </Button>
            </>
          )}
          {profile === null && (
            <>
              <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
                Log in
              </Link>
              <Link href="/signup" className={buttonVariants()}>
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
      {error && (
        <div className="px-4 pb-2 sm:px-6">
          <FieldError>{error}</FieldError>
        </div>
      )}
    </header>
  );
}

function NavLink({ href, label, icon: Icon }: { href: string; label: string; icon: (props: ComponentProps<"svg">) => React.ReactNode }) {
  const current = usePathname().startsWith(href);
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={buttonVariants({ variant: current ? "secondary" : "ghost", className: ITEM })}>
      <Icon aria-hidden="true" className="size-5" />
      {label}
    </Link>
  );
}
