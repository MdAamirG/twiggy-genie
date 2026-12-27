"use client";

import { cn } from "cn";
import { ArrowRight, Bot, Check, Mic, ShieldCheck, ShieldX, UsersRound, Zap } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ConnectGuide } from "@/components/assistants";
import { Copyable } from "@/components/copyable";
import { DishPhoto } from "@/components/dish-photo";
import { GenieDemo } from "@/components/genie-demo";
import { useDemoLogIn } from "@/components/log-in";
import { Lamp } from "@/components/logo";
import { useSession } from "@/components/session";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChoiceChip } from "@/components/ui/chip";
import { FieldError } from "@/components/ui/field";
import { Ambient } from "@/components/ui/surface";
import { demoMinutes } from "@/lib/eta";
import { DEMO_USERS } from "@/lib/options";
import { WALL } from "@/lib/sample-menu";

const LINK = "rounded-sm font-semibold underline decoration-2 underline-offset-4 hover:text-link";
const WIDTH = "mx-auto w-full max-w-7xl px-4 sm:px-6";
const REPO = "https://github.com/MdAamirG/twiggy-genie";

/** Choosing who eats dims what that person can't have, as the shop does. */
export function Landing() {
  return (
    <main className="overflow-x-clip">
      <Hero />
      <section aria-labelledby="genie" className="border-y bg-card">
        <div className={cn(WIDTH, "grid grid-cols-1 items-center gap-x-16 gap-y-8 py-16 lg:grid-cols-2 lg:py-24")}>
          <div className="space-y-4">
            <h2 id="genie" className="type-h1">
              Or just tell Genie
            </h2>
            <p className="type-lead max-w-[42ch] text-muted-foreground">
              Say it in English or Hinglish, typed or out loud. Genie finds what is safe for you and shows the exact bill. It orders only after you say yes.
            </p>
          </div>
          <GenieDemo />
        </div>
      </section>
      <Features />
      <Proof />
      <section aria-labelledby="connect" className={cn(WIDTH, "grid grid-cols-1 items-start gap-x-16 gap-y-8 py-16 lg:grid-cols-2 lg:py-24")}>
        <div className="space-y-4">
          <h2 id="connect" className="type-h1">
            Bring your own assistant
          </h2>
          <p className="type-lead max-w-[42ch] text-muted-foreground">
            Twiggy is also an MCP server. Claude, ChatGPT, Cursor and others can shop with the same eight tools as Genie, under the same rules.
          </p>
          <Link href="/start" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Get an account to connect
          </Link>
        </div>
        <Connect />
      </section>
      <Footer />
    </main>
  );
}

/** Where this page is, so that a copied address is the right one on every copy of the site. */
function Connect() {
  const [url, setUrl] = useState("https://twiggy-genie-web-beta.vercel.app/mcp");
  useEffect(() => setUrl(`${location.origin}/mcp`), []);
  return (
    <div className="space-y-4">
      <Copyable name="address" text={url} className="bg-card" />
      <div className="bg-card">
        <ConnectGuide url={url} />
      </div>
    </div>
  );
}

function Hero() {
  const [eater, setEater] = useState(DEMO_USERS[0]!);
  const { use, chosen, error } = useDemoLogIn();
  const form = useRef<HTMLFormElement>(null);
  // The browser may have another one selected: restored by its Back button, or clicked before this ran.
  useEffect(() => {
    const selected = new FormData(form.current!).get("eater");
    setEater((user) => DEMO_USERS.find(({ email }) => email === selected) ?? user);
  }, []);
  const refused = WALL.filter(({ not_for }) => not_for?.[eater.email]);
  return (
    <div className="relative isolate overflow-hidden">
      <Ambient className="h-full" />
      <div className={cn(WIDTH, "grid items-center gap-x-12 lg:min-h-[min(46rem,calc(100dvh-4rem))] lg:grid-cols-2")}>
        <div className="relative z-10 py-12 lg:py-16">
          <h1 className="type-display">Food delivery that knows what you can’t eat</h1>
          <p className="type-lead mt-6 max-w-[44ch] text-muted-foreground">Browse, chat with Genie, or order from Claude. Every dish is checked against your diet and allergies first.</p>
          <form
            ref={form}
            className="mt-8 space-y-6"
            onSubmit={(event) => {
              event.preventDefault();
              void use(eater);
            }}
          >
            <fieldset>
              <legend className="font-semibold">Who’s eating?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {DEMO_USERS.map((user) => (
                  <ChoiceChip key={user.email} type="radio" name="eater" value={user.email} checked={user === eater} onChange={() => setEater(user)}>
                    {user.name}
                  </ChoiceChip>
                ))}
              </div>
              <p className="type-small mt-2 text-muted-foreground">{eater.about}</p>
            </fieldset>
            <div className="flex flex-wrap gap-3">
              <Link href="/start" className={buttonVariants({ size: "xl" })}>
                <Zap aria-hidden="true" /> Quick start
              </Link>
              <Button type="submit" variant="outline" size="xl" loading={chosen !== undefined}>
                Try as a demo user <ArrowRight aria-hidden="true" />
              </Button>
            </div>
            <FieldError>{error}</FieldError>
          </form>
          <p className="type-small mt-4 text-muted-foreground">Quick start makes you a fresh account with any diet and allergies. Nothing is charged.</p>
        </div>
        <Wall eater={eater.email} />
      </div>
      <p aria-live="polite" className="sr-only">
        {refused.length === 0 ? `${eater.name}: every dish on this page is fine.` : `${eater.name}: ${refused.map(({ name }) => name).join(", ")} can’t be ordered.`}
      </p>
    </div>
  );
}

const FOR_ALL = WALL.filter(({ not_for }) => !not_for);
const NOT_FOR_ALL = WALL.filter(({ not_for }) => not_for);
/** Where the dishes that someone can't have hang, as column and row: once each, where both a phone and a wide screen show them. */
const SPOTS = ["1,3", "3,4", "2,2", "2,3"];

/** Tilted columns of real dishes that drift past each other. The words for it are in the live line above. */
const Wall = ({ eater }: { eater: string }) => (
  <div
    aria-hidden="true"
    className="relative h-88 max-lg:-mx-4 sm:max-lg:-mx-6 mask-y-from-88% lg:absolute lg:inset-y-0 lg:right-0 lg:left-1/2 lg:h-auto lg:mask-l-from-90%"
  >
    <div className="absolute -inset-x-8 -top-24 flex -rotate-6 justify-center gap-4 lg:right-auto lg:left-0">
      {[0, 1, 2, 3, 4, 5].map((column) => (
        <div key={column} className={cn("flex w-36 shrink-0 animate-wall flex-col gap-4 sm:w-44", column % 2 === 1 && "[animation-direction:alternate-reverse]")}>
          {FOR_ALL.map((_, row) => {
            const { name, not_for } = NOT_FOR_ALL[SPOTS.indexOf(`${column},${row}`)] ?? FOR_ALL[(column * 3 + row) % FOR_ALL.length]!;
            const why = not_for?.[eater];
            return (
              <div key={row} className="relative overflow-hidden rounded-xl shadow-2">
                <DishPhoto name={name} sizes="176px" first={row === 1} className={cn("aspect-square w-full rounded-none transition-[filter,opacity] duration-500", why && "opacity-55 grayscale")} />
                <span className={cn("absolute inset-x-2 bottom-2 flex transition-opacity duration-300", why ? "opacity-100" : "opacity-0")}>
                  <Badge tone="photo" className="text-danger">
                    <ShieldX /> {why ?? "fine"}
                  </Badge>
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  </div>
);

const Tile = ({ title, text, className, children }: { title: string; text: string; className?: string; children: ReactNode }) => (
  <li className={cn("flex flex-col justify-between gap-6 overflow-hidden rounded-xl border bg-card p-6 shadow-1", className)}>
    <div className="space-y-2">
      <h3 className="type-h3">{title}</h3>
      <p className="max-w-[44ch] text-muted-foreground">{text}</p>
    </div>
    {children}
  </li>
);

function Features() {
  const { simSpeed } = useSession();
  return (
  <section aria-labelledby="features" className={cn(WIDTH, "py-16 lg:py-24")}>
    <h2 id="features" className="type-h1 max-w-[20ch]">
      One set of rules, every way to order
    </h2>
    <ul className="mt-8 grid gap-4 md:grid-cols-6">
      <Tile className="md:col-span-3 lg:col-span-2" title="Safe by design" text="Diet, allergies and limits are checked by the server, not by a prompt. No page, tool or chat can get around them.">
        <div className="space-y-2">
          <p className="flex items-center gap-3 rounded-lg bg-muted p-2 pr-4">
            <DishPhoto name="Lemon Rice" sizes="48px" className="size-12 rounded-sm opacity-50 grayscale" />
            <span className="flex-1 text-muted-foreground">
              <span className="strike struck">Lemon Rice</span>
            </span>
            <Badge tone="danger">
              <ShieldX aria-hidden="true" /> has peanuts
            </Badge>
          </p>
          <p className="flex items-center gap-3 rounded-lg bg-muted p-2 pr-4">
            <DishPhoto name="Idli Sambar" sizes="48px" className="size-12 rounded-sm" />
            <span className="flex-1 font-semibold">Idli Sambar</span>
            <Badge tone="success">
              <ShieldCheck aria-hidden="true" /> safe for you
            </Badge>
          </p>
        </div>
      </Tile>
      <Tile className="relative min-h-80 bg-highlight text-highlight-foreground md:col-span-3 lg:col-span-4 [&_p]:text-inherit" title="Watch the rider, live and in 3D" text={`The road, the buildings and the scooter, from the kitchen to your door.${simSpeed && simSpeed > 1 ? ` A demo delivery takes about ${demoMinutes(40, simSpeed)} minutes.` : ""}`}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <svg viewBox="0 0 600 320" preserveAspectRatio="xMaxYMax slice" className="absolute inset-x-0 bottom-0 h-3/5 w-full lg:h-4/5" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M-20 300 180 250l120 40 170-110 40-90 120-40" stroke="var(--card)" strokeWidth="26" opacity=".45" />
            <path d="M-20 300 180 250l120 40 170-110" stroke="var(--primary)" strokeWidth="8" />
          </svg>
          <Image src="/rider/rider.webp" alt="" width={640} height={640} sizes="220px" className="absolute right-4 bottom-2 size-44 lg:right-16 lg:size-52" />
        </div>
      </Tile>
      <Tile className="md:col-span-2" title="Your assistant can shop" text="Claude and ChatGPT connect with one address, and can’t place an order you haven’t seen.">
        <p className="flex items-center gap-3 rounded-lg bg-muted p-4 font-semibold">
          <Bot aria-hidden="true" className="size-6 text-link" /> Claude added 2 dishes
          <Check aria-hidden="true" className="ml-auto size-5 text-link" />
        </p>
      </Tile>
      <Tile className="md:col-span-2" title="Order as a group" text="Share a link. Everyone adds their own dishes, each checked for the person who eats it.">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="flex -space-x-2">
            {["bg-primary text-primary-foreground", "bg-highlight text-highlight-foreground", "bg-info-soft text-info"].map((tone, index) => (
              <span key={tone} className={cn("grid size-12 place-items-center rounded-full border-2 border-card font-bold", tone)}>
                {"ARM"[index]}
              </span>
            ))}
          </span>
          <span className="flex items-center gap-2 font-semibold">
            <UsersRound aria-hidden="true" className="size-5 text-link" /> One bill, one host
          </span>
        </div>
      </Tile>
      <Tile className="md:col-span-2" title="Say it your way" text="“Kuch spicy, par peanut nahi.” Talk or type, in English or Hinglish, and hear the answer.">
        <div className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground">
            <Mic aria-hidden="true" className="size-6" />
          </span>
          <span aria-hidden="true" className="flex h-10 items-center gap-1">
            {[16, 28, 40, 24, 36, 20, 32, 40, 24, 12, 28, 16].map((height, index) => (
              <span key={index} style={{ height, animationDelay: `${index * -110}ms` }} className="w-1 animate-wave rounded-full bg-primary" />
            ))}
          </span>
        </div>
      </Tile>
    </ul>
  </section>
  );
}

const NUMBERS = [
  { number: "55/55", text: "test conversations passed" },
  { number: "0", text: "rule violations in any of them" },
  { number: "8", text: "MCP tools, the same for every assistant" },
];

const Proof = () => (
  <section aria-label="Results" className="bg-primary text-primary-foreground [--ring:var(--highlight)]">
    <div className={cn(WIDTH, "flex flex-wrap items-center justify-between gap-x-12 gap-y-6 py-10")}>
      <dl className="flex flex-wrap gap-x-12 gap-y-6">
        {NUMBERS.map(({ number, text }) => (
          <div key={text} className="flex flex-col-reverse">
            <dt className="max-w-44">{text}</dt>
            <dd className="type-figure text-5xl leading-none">{number}</dd>
          </div>
        ))}
      </dl>
      <a href={`${REPO}#evals`} className="rounded-sm font-semibold underline decoration-2 underline-offset-4">
        How it was measured
      </a>
    </div>
  </section>
);

const Footer = () => (
  <footer className="border-t bg-card">
    <div className={cn(WIDTH, "flex flex-wrap items-start justify-between gap-8 py-12")}>
      <div className="max-w-[46ch] space-y-2">
        <p className="flex items-center gap-2 text-link">
          <Lamp className="h-8" /> <span className="type-h2">Twiggy</span>
        </p>
        <p className="text-muted-foreground">A demonstration: its restaurants, orders and deliveries are simulated, and nothing is charged.</p>
      </div>
      <nav aria-label="More" className="flex flex-wrap gap-x-8 gap-y-3">
        <Link className={LINK} href="/signup">
          Sign up
        </Link>
        <Link className={LINK} href="/login">
          Log in
        </Link>
        <a className={LINK} href="/api/docs">
          API docs
        </a>
        <a className={LINK} href={`${REPO}#readme`}>
          Source code
        </a>
        <Link className={LINK} href="/credits">
          Photo credits
        </Link>
      </nav>
    </div>
  </footer>
);
