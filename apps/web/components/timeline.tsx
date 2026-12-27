import { cn } from "cn";
import { Bike, Check, ChefHat, House, type LucideIcon, ReceiptText, X } from "lucide-react";
import { clockTime, type Order, stagesOf, type Status, STATUS_NAMES } from "@/lib/order";

const ICONS: Record<Status, LucideIcon> = { PLACED: ReceiptText, ACCEPTED: Check, PREPARING: ChefHat, OUT_FOR_DELIVERY: Bike, DELIVERED: House, CANCELLED: X };

/** Each stage of an order with its time, real or expected. */
export function Timeline({ order }: { order: Order }) {
  const stages = stagesOf(order);
  return (
    <ol>
      {stages.map(({ status, reached, at }, index) => {
        const Icon = ICONS[status];
        const now = status === order.status;
        return (
          <li key={status} aria-current={now ? "step" : undefined} className="relative flex gap-3 pb-4 last:pb-0">
            {index < stages.length - 1 && (
              <span aria-hidden="true" className="absolute top-8 bottom-0 left-4 w-0.5 -translate-x-1/2 overflow-hidden rounded-full bg-border">
                <span className={cn("block size-full origin-top bg-primary transition-transform duration-700 ease-out", !stages[index + 1]!.reached && "scale-y-0")} />
              </span>
            )}
            <span
              aria-hidden="true"
              className={cn(
                "z-1 grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-300",
                status === "CANCELLED" ? "bg-danger text-card" : reached ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
                now && "ring-4 ring-ring/30",
              )}
            >
              <Icon className="size-4" />
            </span>
            <span className={cn("flex-1 leading-8", now ? "font-bold" : !reached && "text-muted-foreground")}>{STATUS_NAMES[status]}</span>
            <span className={cn("type-small leading-8 tabular-nums", !reached && "text-muted-foreground")}>{at && `${reached ? "" : "about "}${clockTime(at)}`}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** When each stage was reached. What is still to come is on the bar above the map. */
export const Log = ({ order }: { order: Order }) => (
  <ol className="space-y-2">
    {stagesOf(order)
      .filter(({ reached }) => reached)
      .map(({ status, at }) => (
        <li key={status} className="flex gap-4">
          <span className="w-20 shrink-0 text-muted-foreground tabular-nums">{at && clockTime(at)}</span>
          {STATUS_NAMES[status]}
        </li>
      ))}
  </ol>
);

/** The stages in one line, for the card over the map. The words are in the log and the heading, so this is only a picture of them. */
export function StageBar({ order }: { order: Order }) {
  const stages = stagesOf(order);
  return (
    <ol aria-hidden="true" className="flex items-center">
      {stages.map(({ status, reached }, index) => {
        const Icon = ICONS[status];
        const now = status === order.status;
        return (
          <li key={status} className={cn("flex items-center", index > 0 && "flex-1")}>
            {index > 0 && (
              <span className="mx-1 h-1 flex-1 overflow-hidden rounded-full bg-border">
                <span className={cn("block size-full origin-left bg-primary transition-transform duration-700 ease-out", !reached && "scale-x-0")} />
              </span>
            )}
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full transition-colors duration-300",
                reached ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
                now && "animate-pop ring-4 ring-ring/30",
              )}
            >
              <Icon className="size-4" />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
