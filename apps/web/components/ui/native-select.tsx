import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { FIELD } from "@/components/ui/input";

export const NativeSelect = ({ className, selectClass, ...props }: ComponentProps<"select"> & { selectClass?: string }) => (
  <div data-slot="native-select-wrapper" className={cn("relative w-fit has-[select:disabled]:opacity-60", className)}>
    <select data-slot="native-select" className={cn(FIELD, "h-12 w-full scroll-mb-40 cursor-pointer appearance-none pr-10 pl-4", selectClass)} {...props} />
    <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
  </div>
);

/** The list itself is the system's, and so are its colours. */
export const NativeSelectOption = ({ className, ...props }: ComponentProps<"option">) => <option className={cn("bg-[Canvas] text-[CanvasText]", className)} {...props} />;
