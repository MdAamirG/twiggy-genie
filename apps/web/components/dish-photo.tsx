"use client";

import { cn } from "cn";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { photoOf } from "@/lib/dishes";

type Photo = { name: string | undefined; className?: string; /** How wide it is shown, for the browser to choose a file. */ sizes?: string; /** On screen at once, so it isn't lazy. */ first?: boolean };

/** The name is always beside it, so screen readers skip it. The tile behind it shows while there is no photo, or none that loads. */
export function DishPhoto({ name, className, sizes = "160px", first }: Photo) {
  const [failed, setFailed] = useState<string>();
  const src = name && photoOf(name);
  const shape = cn("dish-tile block shrink-0 rounded-md", className);
  if (src && src !== failed) return <Image src={src} alt="" onError={() => setFailed(src)} width={320} height={320} sizes={sizes} preload={first} className={cn(shape, "object-cover")} />;
  return <span aria-hidden="true" className={shape} />;
}

export const PhotoCredits = () => (
  <p className="mt-8">
    <Link href="/credits" className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
      Photo credits
    </Link>
  </p>
);
