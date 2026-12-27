"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** Loaded after the page, so that nothing waits for it. */
const features = () => import("@/lib/motion-features").then(({ domMax }) => domMax);

/** Springs for everything that moves by script. People who asked for less movement get only fades. */
export const MotionProvider = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={features} strict>
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }}>
      {children}
    </MotionConfig>
  </LazyMotion>
);
