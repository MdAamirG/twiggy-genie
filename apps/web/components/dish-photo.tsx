import { cn } from "cn";
import { Utensils } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { photoOf } from "@/lib/dishes";

type Photo = { name: string | undefined; className?: string; /** How wide it is shown, for the browser to choose a file. */ sizes?: string; /** On screen at once, so it isn't lazy. */ first?: boolean };

/** The name is always beside it, so screen readers skip it. Without a photo it is a plain tile of the same size, so nothing jumps. */
export function DishPhoto({ name, className, sizes = "160px", first }: Photo) {
  const src = name && photoOf(name);
  const shape = cn("shrink-0 rounded-md bg-secondary", className);
  if (src) return <Image src={src} alt="" width={320} height={320} sizes={sizes} preload={first} className={cn(shape, "object-cover")} />;
  return (
    <span aria-hidden="true" className={cn(shape, "grid place-items-center text-secondary-foreground/40")}>
      <Utensils className="size-1/3 max-h-12" />
    </span>
  );
}

export const PhotoCredits = () => (
  <p className="mt-8">
    <Link href="/credits" className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
      Photo credits
    </Link>
  </p>
);
