import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import type { ComponentProps } from "react";

/** Shared by everything that is typed or chosen in. */
export const FIELD =
  "min-w-0 rounded-md border border-input/70 bg-card text-base transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground hover:border-input focus-visible:border-ring focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger aria-invalid:focus-visible:outline-danger";

export const Input = ({ className, ...props }: ComponentProps<"input">) => (
  <InputPrimitive data-slot="input" className={cn(FIELD, "h-12 w-full scroll-mb-40 px-4", className)} {...props} />
);
