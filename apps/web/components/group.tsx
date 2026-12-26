"use client";

import { Check, Link2, Minus, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAddressForm } from "@/components/address";
import { PhotoCredits } from "@/components/dish-photo";
import { cardsOf, type Dish, DishCard, type Menu } from "@/components/menu";
import { PlaceOrder, PreviewCard } from "@/components/preview-card";
import { RestaurantFacts, type Restaurant } from "@/components/restaurant-facts";
import { Member, useSession } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { type Consent, type Preview, refusalOf, rupees } from "@/lib/cart";
import { baseOf } from "@/lib/dishes";

type Line = {
  member_id: string;
  added_by: string;
  is_yours: boolean;
  dish_id: string;
  name: string;
  quantity: number;
  line_total: number;
  blocked_reason?: string;
};
type Group = {
  group_id: string;
  status: "open" | "ordered" | "expired";
  expires_at: string;
  restaurant: Restaurant & { is_open: boolean };
  host: string;
  joined: boolean;
  is_host: boolean;
  members: { member_id: string; name: string; is_you: boolean; is_host: boolean }[];
  lines: Line[];
  total: number;
  order?: { order_id?: string; expected_delivery_at?: string };
};

const LOOK_MS = 3000;
/** Once it is ordered, only the host cancelling it is news. */
const LOOK_AFTER_ORDER_MS = 20_000;

/** How often to ask for news. Undefined once there can't be any. */
function paceOf(group: Group | undefined) {
  if (!group || group.status === "open") return LOOK_MS;
  const arrival = group.order?.expected_delivery_at;
  return arrival && Date.now() < Date.parse(arrival) ? LOOK_AFTER_ORDER_MS : undefined;
}
const clock = (time: string) => new Date(time).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
/** What a preview was about. */
const contentOf = ({ lines }: Group) => JSON.stringify(lines.map(({ member_id, dish_id, quantity, blocked_reason }) => [member_id, dish_id, quantity, blocked_reason]));

export const GroupPage = ({ id }: { id: string }) => <Member>{(profile) => <GroupOf id={id} profile={profile} />}</Member>;

/** An order that friends fill together (D121). Core checks each dish for the person who adds it. */
function GroupOf({ id, profile }: { id: string; profile: Profile }) {
  const { setProfile } = useSession();
  const path = `/api/groups/${encodeURIComponent(id)}`;
  const [group, setGroup] = useState<Group>();
  const [problem, setProblem] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  /** Numbers the calls, so that an older answer can't replace a newer one. */
  const calls = useRef({ begun: 0, shown: 0 });

  const ask = useCallback(
    async (method: "GET" | "POST", to: string, body?: object) => {
      const call = ++calls.current.begun;
      const next = await callApi<Group>(method, `${path}${to}`, body);
      if (method === "POST") calls.current.shown = ++calls.current.begun; // what was asked before this change is out of date
      else if (call < calls.current.shown) return;
      else calls.current.shown = call;
      setGroup(next);
      setProblem(undefined);
    },
    [path],
  );
  const failed = useCallback((thrown: unknown) => ((thrown as ApiError).code === "UNAUTHORIZED" ? setProfile(null) : setProblem(thrown as ApiError)), [setProfile]);

  // Everyone sees what the others add. A page that nobody looks at doesn't ask.
  const pace = paceOf(group);
  const missing = problem?.code === "GROUP_NOT_FOUND";
  useEffect(() => {
    if (missing) return;
    const look = () => document.visibilityState === "visible" && void ask("GET", "").catch(failed);
    look();
    if (pace === undefined) return;
    const timer = setInterval(look, pace);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [ask, failed, pace, missing]);

  async function join() {
    setBusy(true);
    await ask("POST", "/join").catch(failed);
    setBusy(false);
  }

  if (!group) {
    return (
      <main className="mx-auto w-full max-w-4xl space-y-4 px-4 py-10 sm:px-6">
        {problem ? <FieldError>{problem.message}</FieldError> : <p role="status">Opening the group order…</p>}
        {problem && (
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            See all restaurants
          </Link>
        )}
      </main>
    );
  }
  const { restaurant, host, status, joined, is_host, order } = group;
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
      <h1 className="max-w-[18ch] text-4xl leading-none font-extrabold sm:text-6xl">{is_host ? "Your group order" : `${host}’s group order`}</h1>
      <div className="mt-2 border-b-4 border-primary pb-3">
        <p className="text-xl font-semibold">From {restaurant.name}</p>
        <RestaurantFacts restaurant={restaurant} />
      </div>

      {status === "expired" && <p className="mt-5 text-lg">This group order has expired. Nothing was ordered. Start a new one from any restaurant’s menu.</p>}
      {status === "ordered" && (
        <div role="status" className="mt-5 space-y-3 rounded-xl bg-highlight/45 p-4 sm:p-5">
          <p className="text-2xl font-bold">{is_host ? "You have ordered" : `${host} has ordered`}</p>
          {order && <p className="text-lg">{order.expected_delivery_at ? `The food arrives at about ${clock(order.expected_delivery_at)}.` : "The order was cancelled since."}</p>}
          {order?.order_id && (
            <Link href={`/orders/${order.order_id}`} className={buttonVariants()}>
              Follow the order
            </Link>
          )}
        </div>
      )}
      {status === "open" && !joined && (
        <div className="mt-6 max-w-[52ch] space-y-4">
          <p className="text-lg">
            Join to add your own dishes. Each one is checked against your diet and allergies, not {host}’s. The others see your name and what you add, but not your allergies.
          </p>
          <Button className="h-13 px-8 text-lg" disabled={busy} focusableWhenDisabled onClick={() => void join()}>
            Join the order
          </Button>
          <FieldError>{problem?.message}</FieldError>
        </div>
      )}
      {joined && (
        <div className="mt-6 grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-5 lg:sticky lg:top-20 lg:order-2 lg:h-fit lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1">
            {status === "open" && <Invite expires_at={group.expires_at} />}
            <Basket group={group} ask={ask} />
            {status === "open" && is_host && <HostOrder path={path} group={group} profile={profile} />}
            {status === "open" && !is_host && <p className="text-muted-foreground">{host} checks the order and places it, for one address.</p>}
            {problem && <FieldError>{problem.message}</FieldError>}
          </div>
          {status === "open" && <GroupMenu group={group} profile={profile} ask={ask} />}
        </div>
      )}
    </main>
  );
}

function Invite({ expires_at }: { expires_at: string }) {
  const [copied, setCopied] = useState<boolean>();
  return (
    <div className="space-y-2">
      <Button
        className="w-full"
        onClick={() =>
          void navigator.clipboard.writeText(location.href).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? <Check aria-hidden="true" className="size-5" /> : <Link2 aria-hidden="true" className="size-5" />} {copied ? "Link copied" : "Copy the link for friends"}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {copied === false ? "Your browser didn’t allow that. Copy the address of this page instead." : `Anyone with the link can join until ${clock(expires_at)}. Each person needs their own login.`}
      </p>
    </div>
  );
}

type Ask = (method: "POST", to: string, body: object) => Promise<void>;

/** Who is in, and what they have. */
function Basket({ group: { members, lines, total, is_host, status }, ask }: { group: Group; ask: Ask }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function change({ dish_id, name, member_id }: Line, quantity: number) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    await ask("POST", "/items", { dish_id, quantity, member_id }).catch((thrown: ApiError) => setError(refusalOf(thrown, name)));
    setBusy(false);
  }
  const shared = { variant: "secondary", disabled: busy, focusableWhenDisabled: true } as const;
  return (
    <section aria-labelledby="group-lines">
      <h2 id="group-lines" className="border-b-4 border-primary pb-1 text-2xl font-bold">
        {members.length === 1 ? "Only you so far" : `${members.length} people`}
      </h2>
      <ul>
        {members.map(({ member_id, name, is_you, is_host: hosts }) => {
          const own = lines.filter((line) => line.member_id === member_id);
          return (
            <li key={member_id} className="border-b py-3">
              <h3 className="text-lg font-bold break-words">
                {name} <span className="font-sans text-base font-normal text-muted-foreground">{[is_you && "you", hosts && "host"].filter(Boolean).join(", ")}</span>
              </h3>
              {own.length === 0 && <p className="text-muted-foreground">Nothing yet</p>}
              <ul>
                {own.map((line) => (
                  <li key={line.dish_id} className="py-1">
                    <div className="flex justify-between gap-3">
                      <span className="min-w-0">
                        {line.quantity} × {line.name}
                      </span>
                      <span className="tabular-nums">{rupees(line.line_total)}</span>
                    </div>
                    {line.blocked_reason && <p className="text-sm text-destructive">Can’t be ordered: {line.blocked_reason}</p>}
                    {status === "open" && (line.is_yours || is_host) && (
                      <div className="mt-1 flex items-center gap-1">
                        {line.is_yours && !line.blocked_reason && (
                          <>
                            <Button {...shared} className="w-11 px-0" aria-label={line.quantity === 1 ? `Remove ${line.name}` : `One less ${line.name}`} onClick={() => void change(line, line.quantity - 1)}>
                              <Minus aria-hidden="true" />
                            </Button>
                            <Button {...shared} className="w-11 px-0" aria-label={`One more ${line.name}`} onClick={() => void change(line, line.quantity + 1)}>
                              <Plus aria-hidden="true" />
                            </Button>
                          </>
                        )}
                        <Button {...shared} variant="ghost" className="-mr-4 ml-auto" aria-label={`Remove ${line.name}${line.is_yours ? "" : `, added by ${line.added_by}`}`} onClick={() => void change(line, 0)}>
                          <Trash2 aria-hidden="true" /> Remove
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <p className="flex items-baseline justify-between pt-3 font-display text-2xl font-bold">
        <span>Total</span>
        <span className="tabular-nums">{rupees(total)}</span>
      </p>
      <FieldError>{error}</FieldError>
    </section>
  );
}

/** For the host alone: the exact order, and the button that places it. It goes away as soon as anyone changes the order. */
function HostOrder({ path, group, profile }: { path: string; group: Group; profile: Profile }) {
  const router = useRouter();
  const openAddress = useAddressForm();
  const [preview, setPreview] = useState<{ of: string; shown: Preview }>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const content = contentOf(group) + profile.address;
  const latest = useRef(content);
  useEffect(() => {
    latest.current = content;
    if (!preview || preview.of === content || busy) return;
    setPreview(undefined);
    setNote("The order changed, so check it again. Nothing is ordered yet.");
  }, [content, preview, busy]);

  async function look() {
    setBusy(true);
    setNote(undefined);
    try {
      const of = latest.current;
      setPreview({ of, shown: await callApi<Preview>("POST", `${path}/preview`) });
    } catch (thrown) {
      const { code, message } = thrown as ApiError;
      if (code === "ADDRESS_REQUIRED") openAddress();
      setNote(code === "ADDRESS_REQUIRED" ? "We need an address to deliver to." : message);
    }
    setBusy(false);
  }

  async function place(consent: Consent) {
    if (busy) return;
    setBusy(true);
    setNote(undefined);
    try {
      const { order_id } = await callApi<{ order_id: string }>("POST", `${path}/order`, consent);
      return router.push(`/orders/${order_id}`);
    } catch (thrown) {
      const { code, message, details } = thrown as ApiError;
      if (code === "CONFIRMATION_USED" && details.order_id) return router.push(`/orders/${details.order_id}`);
      // Without an answer the order may have gone through, so the same confirmation stays: pressing it again tells.
      if (code !== undefined) setPreview(undefined);
      if (code === undefined) setNote("We lost the connection, so we don’t know whether your order went through. Press again to find out: it is never ordered twice.");
      else setNote(code === "CONFIRMATION_EXPIRED" ? "You took a while, so check the order again." : code === "CART_CHANGED" ? "The order changed, so check it again. Nothing is ordered yet." : message);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <p role="status" className={note ? "border-l-4 border-primary pl-3" : undefined}>
        {note}
      </p>
      {preview ? (
        <PreviewCard preview={preview.shown}>
          <PlaceOrder key={preview.shown.confirmation_id} preview={preview.shown} budget={profile.budget} busy={busy} onPlace={(consent) => void place(consent)} />
        </PreviewCard>
      ) : (
        group.lines.length > 0 && (
          <Button className="h-13 w-full text-lg" disabled={busy} focusableWhenDisabled onClick={() => void look()}>
            Check the order
          </Button>
        )
      )}
    </div>
  );
}

function GroupMenu({ group: { restaurant, lines }, profile: { diet, allergens }, ask }: { group: Group; profile: Profile; ask: Ask }) {
  const [menu, setMenu] = useState<Menu>();
  const [failure, setFailure] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState<string>();
  const [refused, setRefused] = useState<{ dish: string; why: string }>();
  useEffect(() => {
    let current = true;
    setFailure(undefined);
    void callApi<Menu>("GET", `/api/restaurants/${restaurant.id}/menu`).then(
      (next) => current && setMenu(next),
      (thrown: ApiError) => current && setFailure(thrown.message),
    );
    return () => {
      current = false;
    };
  }, [restaurant.id, diet, allergens.join(), attempt]);
  const yours = (dish: Dish) => lines.find((line) => line.is_yours && line.dish_id === dish.id)?.quantity ?? 0;

  async function add(dish: Dish) {
    if (adding) return;
    setAdding(dish.id);
    setRefused(undefined);
    await ask("POST", "/items", { dish_id: dish.id, quantity: yours(dish) + 1 }).catch((thrown: ApiError) => setRefused({ dish: dish.id, why: refusalOf(thrown, dish.name) }));
    setAdding(undefined);
  }

  return (
    <section aria-labelledby="group-menu" className="min-w-0">
      <h2 id="group-menu" className="border-b-4 border-primary pb-1 text-2xl font-bold">
        Add your dishes
      </h2>
      {!menu && !failure && (
        <p role="status" className="py-4">
          Opening the menu…
        </p>
      )}
      {failure && (
        <div className="space-y-3 py-4">
          <FieldError>{failure}</FieldError>
          <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </Button>
        </div>
      )}
      <ul>
        {cardsOf(menu?.dishes ?? []).map((versions) => (
          <DishCard
            key={baseOf(versions[0]!.name)}
            versions={versions}
            inCart={yours}
            where="for you"
            canOrder={restaurant.is_open}
            adding={adding}
            refused={refused}
            onAdd={(dish) => void add(dish)}
          />
        ))}
      </ul>
      <PhotoCredits />
    </section>
  );
}
