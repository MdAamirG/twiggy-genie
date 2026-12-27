import { cn } from "cn";
import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

const SHAPE =
  "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform] duration-200 select-none active:scale-[0.97]";
const OFF = "border-border bg-card hover:border-input hover:bg-secondary";
const ON = "border-primary bg-primary text-primary-foreground";

/** A filter that is on or off. */
export const Chip = ({ pressed, className, ...props }: ComponentProps<"button"> & { pressed?: boolean }) => (
  <button type="button" aria-pressed={pressed} className={cn(SHAPE, pressed ? ON : OFF, className)} {...props} />
);

/** The same look for a checkbox or a radio button of a form, which the keyboard and screen readers treat as usual. */
export const ChoiceChip = ({ children, className, ...props }: ComponentProps<"input"> & { children: ReactNode }) => (
  <label
    className={cn(
      SHAPE,
      OFF,
      "group/chip has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
      className,
    )}
  >
    <input className="sr-only" {...props} />
    <Check aria-hidden="true" className="-ml-1 hidden size-4 group-has-checked/chip:block" />
    {children}
  </label>
);
