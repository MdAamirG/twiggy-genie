import { cn } from "cn";

export type VegType = "veg" | "egg" | "nonveg";
const MARKS = {
  veg: { name: "Veg", color: "text-green-700" },
  egg: { name: "Contains egg", color: "text-amber-700" },
  nonveg: { name: "Non-veg", color: "text-red-800" },
};

/** The mark on Indian food packets: a dot for veg, a triangle for non-veg, and here an oval for egg. The shapes differ, not only the colours. */
export function VegMark({ type, withName }: { type: VegType; withName?: boolean }) {
  const { name, color } = MARKS[type];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <svg aria-hidden="true" viewBox="0 0 16 16" className={cn("size-4", color)}>
        <rect x="1" y="1" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
        {type === "veg" && <circle cx="8" cy="8" r="3.5" fill="currentColor" />}
        {type === "egg" && <ellipse cx="8" cy="8" rx="2.75" ry="3.75" fill="none" stroke="currentColor" strokeWidth="1.75" />}
        {type === "nonveg" && <path d="M8 4 12 11.5H4Z" fill="currentColor" />}
      </svg>
      <span className={withName ? undefined : "sr-only"}>{name}</span>
    </span>
  );
}
