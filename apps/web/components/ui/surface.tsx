import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/** A card lies on the page, at the first height. */
export const Card = ({ className, ...props }: ComponentProps<"div">) => <div className={cn("rounded-lg border bg-card shadow-1", className)} {...props} />;

export const Skeleton = ({ className }: { className?: string }) => <span aria-hidden="true" className={cn("skeleton block", className)} />;

/** What a list shows while it loads. `label` is all that a screen reader gets. */
export const Loading = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => (
  <div className={className}>
    <p role="status" className="sr-only">
      {label}
    </p>
    {children}
  </div>
);

/** Nothing is here yet, or something went wrong: what that means, and what to do next. */
export const EmptyState = ({ icon: Icon, title, children, actions }: { icon: LucideIcon; title: string; children?: ReactNode; actions?: ReactNode }) => (
  <div className="mx-auto flex max-w-md animate-rise flex-col items-center gap-4 px-4 py-12 text-center">
    <span className="grid size-16 place-items-center rounded-full bg-highlight text-highlight-foreground">
      <Icon aria-hidden="true" className="size-8" />
    </span>
    <div className="space-y-2">
      <h2 className="type-h3">{title}</h2>
      {children && <div className="text-muted-foreground">{children}</div>}
    </div>
    {actions && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
  </div>
);

/** Lamplight behind a page: two soft glows that drift slowly, and stand still for people who asked for less movement. */
export const Ambient = ({ className }: { className?: string }) => (
  <div aria-hidden="true" className={cn("pointer-events-none absolute top-0 left-1/2 -z-10 h-160 w-screen -translate-x-1/2 overflow-hidden mask-b-from-60%", className)}>
    <div className="absolute -top-48 -right-32 size-[40rem] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--glow-warm),transparent)]" />
    <div className="absolute -top-32 -left-48 size-[36rem] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--glow-cool),transparent)] [animation-delay:-12s] [animation-direction:alternate-reverse]" />
  </div>
);

/** The width and margins of every page. */
export const Page = ({ wide, className, ...props }: ComponentProps<"main"> & { wide?: boolean }) => (
  <main className={cn("relative mx-auto w-full flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12", wide ? "max-w-7xl" : "max-w-5xl", className)} {...props} />
);
