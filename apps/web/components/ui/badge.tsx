import { cn } from "cn";
import type { ComponentProps } from "react";

const TONES = {
  neutral: "bg-secondary text-secondary-foreground",
  success: "bg-success-soft text-success",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  /** On a photo. */
  photo: "bg-(--glass-solid) text-foreground shadow-1",
};

export const Badge = ({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: keyof typeof TONES }) => (
  <span
    className={cn("type-caption inline-flex min-h-6 w-fit shrink-0 items-center gap-1 rounded-full px-2 py-1 font-semibold [&_svg]:size-3 [&_svg]:shrink-0", TONES[tone], className)}
    {...props}
  />
);
