import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const variants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out select-none active:scale-[0.97] aria-disabled:cursor-default aria-disabled:opacity-60 aria-disabled:active:scale-100 disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-1 hover:bg-primary-hover hover:shadow-2",
        highlight: "bg-highlight text-highlight-foreground hover:brightness-105",
        outline: "border-input/60 bg-card/60 hover:border-input hover:bg-secondary",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        ghost: "hover:bg-secondary hover:text-secondary-foreground",
        destructive: "bg-danger-soft text-danger hover:bg-danger hover:text-card",
        warn: "bg-warn text-card shadow-1 hover:brightness-110",
        link: "rounded-sm text-link underline decoration-1 underline-offset-4 hover:decoration-2",
      },
      size: {
        default: "h-11 px-4",
        sm: "h-9 px-3 text-sm [&_svg:not([class*='size-'])]:size-4",
        lg: "h-12 px-6",
        xl: "h-14 px-8 text-lg",
        icon: "size-11 px-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

/** A link that looks like a button takes these classes. A variant or `className` wins over what every button has. */
const buttonVariants = (props?: Parameters<typeof variants>[0]) => cn(variants(props));

type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof variants> & { /** Keeps its width and its name, and can't be pressed again. */ loading?: boolean };

function Button({ className, variant, size, loading, disabled, children, ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      aria-busy={loading || undefined}
      disabled={loading || disabled}
      focusableWhenDisabled={loading || undefined}
      className={cn(buttonVariants({ variant, size }), loading && "relative", className)}
      {...props}
    >
      {loading ? (
        <>
          <span className="inline-flex items-center gap-2 opacity-0">{children}</span>
          <Dots className="absolute inset-0 m-auto" />
        </>
      ) : (
        children
      )}
    </ButtonPrimitive>
  );
}

/** Three dots that take turns. Decoration: the text or `aria-busy` beside it says that something is going on. */
export const Dots = ({ className }: { className?: string }) => (
  <span aria-hidden="true" className={cn("flex h-2 w-fit items-center gap-1", className)}>
    {[0, 1, 2].map((dot) => (
      <span key={dot} style={{ animationDelay: `${dot * 140}ms` }} className="size-2 animate-pulse rounded-full bg-current" />
    ))}
  </span>
);

export { Button, buttonVariants };
