"use client";

import { Tabs } from "@base-ui/react/tabs";
import { Bike, Brain, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Drawer } from "vaul";
import { CartPanel } from "@/components/cart-panel";
import { OrderStatus } from "@/components/order-status";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Profile } from "@/lib/api";
import { type Cart, countOf, rupees } from "@/lib/cart";
import { DIETS } from "@/lib/options";
import { isActive, type Order, STATUS_NAMES } from "@/lib/order";

/** What Genie keeps in mind, as far as this page can tell from the chat. */
export type Memory = { avoiding: string[]; limit: number | null; dish: string | undefined; usual: string | undefined };
type PanelProps = { cart: Cart | undefined; orders: Order[]; memory: Memory; profile: Profile };
type Tab = "cart" | "orders" | "memory";

/** Beside the chat on a wide screen. */
export const SidePanel = (props: PanelProps) => (
  <aside aria-label="Your cart, orders and what Genie remembers" className="glass sticky top-24 hidden h-fit max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl lg:block">
    <PanelTabs {...props} />
  </aside>
);

/** The same on a phone, as small buttons under the message box that open a drawer. */
export function PanelDrawer(props: PanelProps) {
  const { cart, orders } = props;
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("cart");
  const active = orders.find(isActive);
  const pills = [
    { value: "cart", icon: ShoppingBag, label: cart && cart.lines.length > 0 ? `${countOf(cart)} · ${rupees(cart.total)}` : "Cart", short: cart && cart.lines.length > 0 ? rupees(cart.total) : "Cart" },
    { value: "orders", icon: Bike, label: active ? `Live: ${STATUS_NAMES[active.status]}` : "Orders", short: active ? "Live" : "Orders" },
    { value: "memory", icon: Brain, label: "Memory", short: "Memory" },
  ] as const;
  return (
    <div className="flex min-w-0 lg:hidden">
      {pills.map(({ value, icon: Icon, label, short }) => (
        <button
          key={value}
          type="button"
          aria-haspopup="dialog"
          aria-label={label}
          className="type-caption flex h-9 cursor-pointer items-center gap-1 rounded-full px-2 font-semibold whitespace-nowrap text-muted-foreground tabular-nums transition-colors hover:bg-secondary hover:text-foreground"
          onClick={() => {
            setTab(value);
            setOpen(true);
          }}
        >
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          <span className="sm:hidden">{short}</span>
          <span className="max-sm:hidden">{label}</span>
        </button>
      ))}
      <Drawer.Root open={open} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/45" />
          <Drawer.Content aria-describedby={undefined} className="glass glass-over fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-xl pb-[env(safe-area-inset-bottom)] text-foreground">
            <Drawer.Handle className="mt-3 shrink-0" />
            <Drawer.Title className="sr-only">Your cart, orders and what Genie remembers</Drawer.Title>
            <div className="overflow-y-auto">
              <PanelTabs {...props} start={tab} onLeave={() => setOpen(false)} />
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}

function PanelTabs({ cart, orders, memory, profile, start = "cart", onLeave }: PanelProps & { start?: Tab; onLeave?: () => void }) {
  const tabs = [
    { value: "cart", label: "Cart", icon: ShoppingBag, count: cart?.lines.reduce((sum, { quantity }) => sum + quantity, 0) ?? 0 },
    { value: "orders", label: "Orders", icon: Bike, count: orders.filter(isActive).length },
    { value: "memory", label: "Memory", icon: Brain, count: 0 },
  ];
  return (
    <Tabs.Root defaultValue={start}>
      <Tabs.List className="relative m-3 grid grid-cols-3 rounded-md bg-secondary p-1">
        {tabs.map(({ value, label, icon: Icon, count }) => (
          <Tabs.Tab
            key={value}
            value={value}
            className="type-small z-1 flex h-10 cursor-pointer items-center justify-center gap-1 rounded-sm font-semibold text-muted-foreground transition-colors data-active:text-foreground"
          >
            <Icon aria-hidden="true" className="size-4" /> {label}
            {count > 0 && (
              <span key={count} className="type-caption grid h-5 min-w-5 animate-pop place-items-center rounded-full bg-primary px-1 font-bold text-primary-foreground tabular-nums">
                {count}
              </span>
            )}
          </Tabs.Tab>
        ))}
        <Tabs.Indicator className="absolute top-1 left-0 h-10 w-(--active-tab-width) translate-x-(--active-tab-left) rounded-sm bg-card shadow-1 transition-[translate,width] duration-300 ease-spring" />
      </Tabs.List>
      <Tabs.Panel value="cart" className="px-6 pt-2 pb-6">
        {cart && <CartPanel cart={cart} />}
        {cart && cart.lines.length > 0 && (
          <Link href="/checkout" onClick={onLeave} className={buttonVariants({ variant: "secondary", className: "mt-4 w-full" })}>
            Check out here
          </Link>
        )}
      </Tabs.Panel>
      <Tabs.Panel value="orders" className="px-6 pt-2 pb-6">
        <OrderStatus orders={orders} />
      </Tabs.Panel>
      <Tabs.Panel value="memory" className="px-6 pt-2 pb-6">
        <MemoryPanel memory={memory} profile={profile} />
      </Tabs.Panel>
    </Tabs.Root>
  );
}

const without = (keys: string[]) => keys.map((key) => `No ${key.replaceAll("_", " ")}`);

const MemoryPanel = ({ memory: { avoiding, limit, dish, usual }, profile }: { memory: Memory; profile: Profile }) => (
  <>
    <dl className="space-y-4">
      <Fact name="Always, from your profile">
        <Tags of={[DIETS[profile.diet as keyof typeof DIETS]]} tone="neutral" />
        {profile.allergens.length > 0 && <Tags of={without(profile.allergens)} tone="success" />}
      </Fact>
      <Fact name="Said in this chat">{avoiding.length > 0 ? <Tags of={without(avoiding)} tone="warn" /> : <Nothing>No other allergies yet</Nothing>}</Fact>
      <Fact name="Most an order may cost">
        {limit === null ? <Nothing>No limit. Above ₹2,000 Genie still asks twice.</Nothing> : <span className="type-figure text-xl">{rupees(limit)}</span>}
      </Fact>
      <Fact name="Dish we’re talking about">{dish ?? <Nothing>None yet</Nothing>}</Fact>
      <Fact name="Your usual">{usual ?? <Nothing>Order a dish again and it shows here</Nothing>}</Fact>
    </dl>
    <Link href="/profile" className="mt-2 inline-flex min-h-11 items-center rounded-sm font-semibold text-link underline underline-offset-4">
      Change your profile
    </Link>
  </>
);

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt className="type-small mb-1 text-muted-foreground">{name}</dt>
    <dd className="font-semibold">{children}</dd>
  </div>
);
const Nothing = ({ children }: { children: ReactNode }) => <span className="font-normal text-muted-foreground">{children}</span>;
const Tags = ({ of, tone }: { of: string[]; tone: "neutral" | "success" | "warn" }) => (
  <span className="mr-2 inline-flex flex-wrap gap-2">
    {of.map((tag) => (
      <Badge key={tag} tone={tone}>
        {tag}
      </Badge>
    ))}
  </span>
);
