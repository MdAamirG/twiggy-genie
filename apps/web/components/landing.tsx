"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDemoLogIn } from "@/components/log-in";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { rupees } from "@/lib/cart";
import { DEMO_USERS } from "@/lib/options";
import { SAMPLE_MENU } from "@/lib/sample-menu";
import { cn } from "cn";

const LINK = "font-semibold underline decoration-2 underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring";

/** Printed like a takeaway menu, in two inks (D102). Choosing who eats strikes out what that person can't have, as the shop does. */
export function Landing() {
  const [eater, setEater] = useState(DEMO_USERS[0]!);
  const { use, chosen, error } = useDemoLogIn();
  const form = useRef<HTMLFormElement>(null);
  // The browser may have another one selected: restored by its Back button, or clicked before this ran.
  useEffect(() => {
    const selected = new FormData(form.current!).get("eater");
    setEater((user) => DEMO_USERS.find(({ email }) => email === selected) ?? user);
  }, []);
  return (
    <main>
      <div className="bg-highlight text-primary">
        <div className="mx-auto grid max-w-6xl gap-x-16 px-4 pt-8 pb-14 sm:px-6 sm:pt-14 sm:pb-20 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <h1 className="max-w-[13ch] text-5xl leading-[0.95] font-extrabold tracking-tight sm:text-7xl lg:col-span-2 lg:text-8xl">
            Food delivery that knows what you can’t eat
          </h1>

          <form
            ref={form}
            className="mt-8 h-fit space-y-5 sm:mt-14"
            onSubmit={(event) => {
              event.preventDefault();
              void use(eater);
            }}
          >
            <fieldset>
              <legend className="text-lg font-semibold">Who’s eating?</legend>
              <div className="mt-2">
                {DEMO_USERS.map((user) => (
                  <label
                    key={user.email}
                    className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg py-1.5 has-focus-visible:ring-3 has-focus-visible:ring-primary"
                  >
                    <input type="radio" name="eater" value={user.email} className="size-5 shrink-0 accent-primary outline-none" checked={user === eater} onChange={() => setEater(user)} />
                    <span className="leading-tight">
                      <span className="block font-display text-xl font-bold">{user.name}</span>
                      {user.about}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" className="h-13 w-full text-lg" disabled={chosen !== undefined} focusableWhenDisabled>
              {chosen ? "One moment…" : "Start shopping"}
            </Button>
            <FieldError className="font-semibold text-primary">{error}</FieldError>
            <p className="text-sm leading-snug">These are shared demo accounts, so don’t enter real details. No sign-up, and nothing is charged.</p>
          </form>

          <section aria-labelledby="menu" className="mt-10 sm:mt-14">
            <h2 id="menu" className="flex flex-wrap items-baseline justify-between gap-x-6 border-b-4 border-primary pb-1 text-xl font-bold">
              {SAMPLE_MENU.name} <span className="font-sans text-base font-medium">Menu for: {eater.name}</span>
            </h2>
            <ul>
              {SAMPLE_MENU.dishes.map(({ id, name, price, not_for }) => {
                const why = not_for?.[eater.email];
                return (
                  <li key={id} className="flex items-baseline justify-between gap-4 border-b border-primary/30 py-2.5 sm:py-3">
                    <span className="min-w-0 font-display text-2xl leading-tight font-bold sm:text-4xl">
                      <span className={cn("strike", why && "struck")}>{name}</span>
                    </span>
                    <span className="shrink-0 text-right text-lg font-semibold tabular-nums sm:text-xl">{why ? <>No: {why}</> : rupees(price)}</span>
                  </li>
                );
              })}
            </ul>
            <p aria-live="polite" className="sr-only">
              {eater.name}: {SAMPLE_MENU.dishes.filter(({ not_for }) => not_for?.[eater.email]).map(({ name }) => name).join(" and ") || "nothing"} struck out.
            </p>
          </section>
        </div>
      </div>

      <section aria-labelledby="genie" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-24">
        <h2 id="genie" className="max-w-[18ch] text-4xl leading-none font-extrabold sm:text-5xl">
          Or just tell Genie
        </h2>
        <p className="mt-4 max-w-[52ch] text-lg">
          Genie is Twiggy’s assistant. It understands English and Hinglish, fills your cart, and orders only after you say yes to the exact order.
        </p>
        <dl className="mt-10 grid gap-x-8 gap-y-5 font-display text-2xl leading-snug font-semibold sm:grid-cols-[6rem_minmax(0,1fr)] sm:text-3xl">
          <Line who="You">Something spicy under ₹300</Line>
          <Line who="Genie" genie>
            Mysore Masala Dosa from Dosa Express 2 is ₹272. Shall I order it?
          </Line>
          <Line who="You">Haan, kar do</Line>
        </dl>
      </section>

      <footer className="[--ring:var(--highlight)] bg-primary text-primary-foreground">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-2">
          <p className="max-w-[46ch]">
            <strong className="block font-display text-2xl">Order from Claude or Cursor</strong>
            Any MCP client can shop here under the same rules. The{" "}
            <a className={LINK} href="https://github.com/MdAamirG/twiggy-genie#readme">
              README
            </a>{" "}
            shows how to connect one, and the{" "}
            <a className={LINK} href="/api/docs">
              API docs
            </a>{" "}
            list every route.
          </p>
          <p className="max-w-[46ch] md:justify-self-end">
            <strong className="block font-display text-2xl">Keep your own profile</strong>
            <Link className={LINK} href="/signup">
              Sign up
            </Link>{" "}
            to save your diet, allergies and address, or{" "}
            <Link className={LINK} href="/login">
              log in
            </Link>
            . Twiggy is a demonstration: its restaurants, orders and deliveries are simulated.
          </p>
        </div>
      </footer>
    </main>
  );
}

const Line = ({ who, genie, children }: { who: string; genie?: boolean; children: string }) => (
  <>
    <dt className="font-sans text-lg leading-10 font-medium text-muted-foreground max-sm:-mb-5 max-sm:leading-normal">{who}</dt>
    <dd className={genie ? "text-primary" : undefined}>{children}</dd>
  </>
);
