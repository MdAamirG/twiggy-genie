"use client";

import { cn } from "cn";
import { Check, Clock, Crown, Link2, Trash2, UsersRound } from "lucide-react";
import { m } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAddressForm } from "@/components/address";
import { Stepper } from "@/components/cart-panel";
import { PhotoCredits } from "@/components/dish-photo";
import { type Dish, DishList, DishPlaceholders, type Menu } from "@/components/menu";
import { PlaceOrder, PreviewCard } from "@/components/preview-card";
import { RestaurantFacts, type Restaurant } from "@/components/restaurant-facts";
import { Member, useSession } from "@/components/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Ambient, Card, EmptyState, Loading, Page, Skeleton } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";
import { ApiError, callApi, type Profile } from "@/lib/api";
import { type Consent, type Preview, refusalOf, rupees } from "@/lib/cart";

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
/** What the others did since the last look, in a line each. */
function newsIn(before: Group, now: Group) {
  const joined = now.members.filter(({ member_id, is_you }) => !is_you && !before.members.some((member) => member.member_id === member_id)).map(({ name }) => `${name} joined`);
  const had = (line: Line) => before.lines.find(({ member_id, dish_id }) => member_id === line.member_id && dish_id === line.dish_id)?.quantity ?? 0;
  const added = now.lines.filter((line) => !line.is_yours && line.quantity > had(line)).map(({ added_by, name }) => `${added_by} added ${name}`);
  return [...joined, ...added];
}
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
  const seen = useRef<Group>(undefined);
  useEffect(() => {
    if (seen.current?.joined && group) for (const line of newsIn(seen.current, group)) toast(line);
    seen.current = group;
  }, [group]);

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
    return problem ? (
      <main className="flex-1">
        <EmptyState
          icon={UsersRound}
          title={missing ? "This group order isn’t here" : "The group order didn’t open"}
          actions={
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              See all restaurants
            </Link>
          }
        >
          {problem.message}
        </EmptyState>
      </main>
    ) : (
      <Page wide>
        <Loading label="Opening the group order…" className="space-y-4">
          <Skeleton className="h-12 w-2/3 max-w-lg" />
          <Skeleton className="h-6 w-1/2 max-w-sm" />
          <DishPlaceholders />
        </Loading>
      </Page>
    );
  }
  const { restaurant, host, status, joined, is_host, order, members } = group;
  return (
    <Page wide>
      <Ambient />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="space-y-2">
          <h1 className="type-h1">{is_host ? "Your group order" : `${host}’s group order`}</h1>
          <p className="type-h4">From {restaurant.name}</p>
          <RestaurantFacts restaurant={restaurant} />
        </div>
        {joined && (
          <div className="flex items-center gap-3">
            <ul aria-label="Who is in" className="flex -space-x-2">
              {members.map((member, index) => (
                <m.li key={member.member_id} layout initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}>
                  <Avatar name={member.name} index={index} />
                </m.li>
              ))}
            </ul>
            {status === "open" && (
              <span className="type-small flex items-center gap-2 font-semibold text-link">
                <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-link" /> Live
              </span>
            )}
          </div>
        )}
      </div>

      {status === "expired" && (
        <EmptyState
          icon={Clock}
          title="This group order has expired"
          actions={
            <Link href="/" className={buttonVariants()}>
              See restaurants
            </Link>
          }
        >
          Nothing was ordered. Start a new one from any restaurant’s menu.
        </EmptyState>
      )}
      {status === "ordered" && (
        <div role="status" className="mt-6 max-w-xl animate-rise space-y-4 rounded-xl bg-secondary p-6">
          <p className="type-h2">{is_host ? "You have ordered" : `${host} has ordered`}</p>
          {order && <p>{order.expected_delivery_at ? `The food arrives at about ${clock(order.expected_delivery_at)}.` : "The order was cancelled since."}</p>}
          {order?.order_id && (
            <Link href={`/orders/${order.order_id}`} className={buttonVariants()}>
              Follow the order
            </Link>
          )}
        </div>
      )}
      {status === "open" && !joined && (
        <Card className="mt-8 max-w-xl space-y-4 p-6">
          <p>
            Join to add your own dishes. Each one is checked against your diet and allergies, not {host}’s. The others see your name and what you add, but not your allergies.
          </p>
          <Button size="xl" loading={busy} onClick={() => void join()}>
            Join the order
          </Button>
          <FieldError>{problem?.message}</FieldError>
        </Card>
      )}
      {joined && (
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-6 lg:sticky lg:top-24 lg:order-2 lg:h-fit lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:p-1">
            {status === "open" && <Invite expires_at={group.expires_at} />}
            <Basket group={group} ask={ask} />
            {status === "open" && is_host && <HostOrder path={path} group={group} profile={profile} />}
            {status === "open" && !is_host && (
              <p className="type-small flex gap-2 text-muted-foreground">
                <Crown aria-hidden="true" className="size-5 shrink-0" /> Only {host} can check the order and place it, for one address.
              </p>
            )}
            {problem && <FieldError>{problem.message}</FieldError>}
          </div>
          {status === "open" && <GroupMenu group={group} profile={profile} ask={ask} />}
        </div>
      )}
    </Page>
  );
}

const AVATARS = ["bg-primary text-primary-foreground", "bg-highlight text-highlight-foreground", "bg-info-soft text-info", "bg-secondary text-secondary-foreground", "bg-warn-soft text-warn"];
const Avatar = ({ name, index }: { name: string; index: number }) => (
  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full border-2 border-card font-bold", AVATARS[index % AVATARS.length])}>
    <span aria-hidden="true">{name.replace("Demo: ", "").trim()[0]?.toUpperCase() ?? "?"}</span>
    <span className="sr-only">{name}</span>
  </span>
);

function Invite({ expires_at }: { expires_at: string }) {
  const [copied, setCopied] = useState<boolean>();
  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        className="w-full"
        onClick={() =>
          void navigator.clipboard.writeText(location.href).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />} {copied ? "Link copied" : "Copy the link for friends"}
      </Button>
      <p role="status" className="type-small text-muted-foreground">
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
  return (
    <Card className="p-6">
      <section aria-labelledby="group-lines">
        <h2 id="group-lines" className="type-h3">
          {members.length === 1 ? "Only you so far" : `${members.length} people`}
        </h2>
        <ul className="divide-y">
          {members.map(({ member_id, name, is_you, is_host: hosts }, index) => {
            const own = lines.filter((line) => line.member_id === member_id);
            return (
              <li key={member_id} className="py-4">
                <div className="flex items-center gap-3">
                  <Avatar name={name} index={index} />
                  <h3 className="type-h4 min-w-0 flex-1 break-words">{is_you ? `${name} (you)` : name}</h3>
                  {hosts && (
                    <Badge>
                      <Crown aria-hidden="true" /> Host
                    </Badge>
                  )}
                </div>
                {own.length === 0 && <p className="type-small mt-1 pl-13 text-muted-foreground">Nothing yet</p>}
                <ul className="pl-13">
                  {own.map((line) => (
                    <m.li key={line.dish_id} layout="position" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} className="pt-3">
                      <div className="flex justify-between gap-3 font-semibold">
                        <span className="min-w-0">
                          {line.quantity} × {line.name}
                        </span>
                        <span className="type-figure">{rupees(line.line_total)}</span>
                      </div>
                      {line.blocked_reason && <p className="type-small text-danger">Can’t be ordered: {line.blocked_reason}</p>}
                      {status === "open" && (line.is_yours || is_host) && (
                        <div className="mt-2 flex items-center justify-between">
                          {line.is_yours && !line.blocked_reason && <Stepper name={line.name} quantity={line.quantity} busy={busy} onSet={(next) => void change(line, next)} />}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="ml-auto text-muted-foreground"
                            disabled={busy}
                            focusableWhenDisabled
                            aria-label={`Remove ${line.name}${line.is_yours ? "" : `, added by ${line.added_by}`}`}
                            onClick={() => void change(line, 0)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </m.li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
        <p className="flex items-baseline justify-between border-t border-dashed border-input/60 pt-4">
          <span className="type-h4">Total</span>
          <span key={total} className="type-figure animate-pop text-3xl leading-none">
            {rupees(total)}
          </span>
        </p>
        <FieldError>{error}</FieldError>
      </section>
    </Card>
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
      <p role="status" className={note ? "rounded-md bg-warn-soft px-4 py-3" : "sr-only"}>
        {note}
      </p>
      {preview ? (
        <PreviewCard preview={preview.shown} budget={profile.budget}>
          <PlaceOrder key={preview.shown.confirmation_id} preview={preview.shown} busy={busy} onPlace={(consent) => void place(consent)} />
        </PreviewCard>
      ) : (
        group.lines.length > 0 && (
          <Button size="xl" className="w-full" loading={busy} onClick={() => void look()}>
            Check the order
          </Button>
        )
      )}
    </div>
  );
}

function GroupMenu({ group: { restaurant, lines, is_host }, profile: { diet, allergens }, ask }: { group: Group; profile: Profile; ask: Ask }) {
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

  async function set(dish: Dish, quantity: number) {
    if (adding) return;
    setAdding(dish.id);
    setRefused(undefined);
    await ask("POST", "/items", { dish_id: dish.id, quantity }).catch((thrown: ApiError) => setRefused({ dish: dish.id, why: refusalOf(thrown, dish.name) }));
    setAdding(undefined);
  }

  return (
    <section aria-labelledby="group-menu" className="min-w-0">
      <h2 id="group-menu" className="type-h2">
        Add your dishes
      </h2>
      {!menu && !failure && (
        <Loading label="Opening the menu…">
          <DishPlaceholders />
        </Loading>
      )}
      {failure && (
        <div className="space-y-4 py-4">
          <FieldError>{failure}</FieldError>
          <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </Button>
        </div>
      )}
      {menu && <DishList dishes={menu.dishes} inCart={yours} elsewhere={!is_host} canOrder={restaurant.is_open} adding={adding} refused={refused} onSet={(dish, quantity) => void set(dish, quantity)} />}
      <PhotoCredits />
    </section>
  );
}
