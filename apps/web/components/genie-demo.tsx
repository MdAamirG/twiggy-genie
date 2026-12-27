"use client";

import { Check, RotateCcw } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { DishPhoto } from "@/components/dish-photo";
import { GenieAvatar } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Spice, VegMark } from "@/components/veg-mark";
import { WhyChips } from "@/components/why-chips";
import { rupees } from "@/lib/cart";
import { SAMPLE_ORDER } from "@/lib/sample-menu";

/** How long each step stays the last one. */
const PAUSES = [700, 1100, 1800, 1500, 1100, 0];
const LAST = PAUSES.length - 1;

/** A real order with Genie, played back when it comes into view. Nothing here calls the API. */
export function GenieDemo() {
  const box = useRef<HTMLDivElement>(null);
  /** Everything at first, for those without a script or with less movement. */
  const [step, setStep] = useState(LAST);
  const [playing, setPlaying] = useState(false);
  function play() {
    setStep(0);
    setPlaying(true);
  }

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watcher.disconnect();
        play();
      },
      { threshold: 0.4 },
    );
    watcher.observe(box.current!);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (step === LAST) return setPlaying(false);
    const timer = setTimeout(() => setStep(step + 1), PAUSES[step]);
    return () => clearTimeout(timer);
  }, [playing, step]);

  const { restaurant, dish, request } = SAMPLE_ORDER;
  return (
    <figure ref={box} className="relative">
      <div className="flex h-136 flex-col gap-4 overflow-hidden rounded-xl border bg-background p-4 shadow-2 sm:p-6">
        <AnimatePresence initial={false}>
          <You key="ask">{request}</You>
          {step === 1 && (
            <Genie key="busy">
              <p className="shimmer-text w-fit font-semibold">Searching the menus near you</p>
            </Genie>
          )}
          {step >= 2 && (
            <Genie key="offer">
              <p>This one is spicy and has no peanut. Shall I order it?</p>
              <div className="mt-3 flex gap-4 rounded-lg border bg-card p-3 shadow-1">
                <DishPhoto name={dish.name} sizes="96px" className="size-24" />
                <div className="min-w-0 space-y-1">
                  <p className="type-h4">{dish.name}</p>
                  <p className="type-small flex flex-wrap items-center gap-2 text-muted-foreground">
                    <VegMark type="veg" /> {restaurant.name} <Spice level={dish.spice_level} />
                  </p>
                  <p className="type-figure">{rupees(dish.price)}</p>
                </div>
              </div>
              <div className="mt-3">
                <WhyChips why={["Veg", "No peanut", "Under ₹300", `${dish.eta_min} min`]} />
              </div>
            </Genie>
          )}
          {step >= 3 && <You key="yes">Haan, kar do</You>}
          {step >= 5 && (
            <Genie key="placed">
              <p className="flex items-center gap-3 rounded-lg bg-success-soft p-4 font-semibold">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success text-card">
                  <Check aria-hidden="true" className="size-5" />
                </span>
                Order ho gaya! {rupees(dish.price)}, on its way soon.
              </p>
            </Genie>
          )}
        </AnimatePresence>
      </div>
      <figcaption className="type-small mt-2 flex min-h-11 items-center justify-between gap-4 text-muted-foreground">
        An example with the vegetarian demo user
        <Button variant="ghost" size="sm" disabled={playing} onClick={play}>
          <RotateCcw aria-hidden="true" /> Replay
        </Button>
      </figcaption>
    </figure>
  );
}

const enter = { layout: "position", initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0 } } } as const;
const You = ({ children }: { children: ReactNode }) => (
  <m.p {...enter} className="ml-auto w-fit max-w-[80%] rounded-xl rounded-br-sm bg-primary px-4 py-3 text-primary-foreground">
    <span className="sr-only">You: </span>
    {children}
  </m.p>
);
const Genie = ({ children }: { children: ReactNode }) => (
  <m.div {...enter} className="flex gap-3">
    <GenieAvatar />
    <div className="min-w-0 flex-1 pt-2">
      <span className="sr-only">Genie: </span>
      {children}
    </div>
  </m.div>
);
