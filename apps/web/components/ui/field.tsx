import { cn } from "cn";
import type { ComponentProps } from "react";

export const FieldGroup = ({ className, ...props }: ComponentProps<"div">) => <div data-slot="field-group" className={cn("flex w-full flex-col gap-6", className)} {...props} />;

export const Field = ({ className, ...props }: ComponentProps<"div">) => <div data-slot="field" role="group" className={cn("flex w-full flex-col gap-2 *:w-full", className)} {...props} />;

export const FieldLabel = ({ className, ...props }: ComponentProps<"label">) => <label data-slot="field-label" className={cn("w-fit font-semibold", className)} {...props} />;

export const FieldDescription = ({ className, ...props }: ComponentProps<"p">) => (
  <p data-slot="field-description" className={cn("type-small text-muted-foreground", className)} {...props} />
);

export const FieldError = ({ className, children, ...props }: ComponentProps<"div">) =>
  children ? (
    <div role="alert" data-slot="field-error" className={cn("font-medium text-danger", className)} {...props}>
      {children}
    </div>
  ) : null;
