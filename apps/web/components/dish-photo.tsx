import { Utensils } from "lucide-react";
import Link from "next/link";
import { photoOf } from "@/lib/dishes";
import { cn } from "cn";

/** The name is always beside it, so screen readers skip it. Without a photo it is a plain tile of the same size, so nothing jumps. */
export function DishPhoto({ name, className }: { name: string | undefined; className: string }) {
  const src = name && photoOf(name);
  const shape = cn("shrink-0 rounded-xl bg-secondary", className);
  if (src) return <img src={src} alt="" width={320} height={320} loading="lazy" decoding="async" className={cn(shape, "object-cover")} />;
  return (
    <span aria-hidden="true" className={cn(shape, "grid place-items-center text-primary/40")}>
      <Utensils className="size-1/3" />
    </span>
  );
}

export const PhotoCredits = () => (
  <p className="mt-8">
    <Link href="/credits" className="inline-flex min-h-11 items-center rounded-lg text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring">
      Photo credits
    </Link>
  </p>
);
