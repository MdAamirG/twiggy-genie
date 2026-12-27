import { Check, X } from "lucide-react";
import { clockTime, type Order, stagesOf, STATUS_NAMES } from "@/lib/order";
import { cn } from "cn";

/** Each stage of an order with its time, real or expected. */
export function Timeline({ order }: { order: Order }) {
  const stages = stagesOf(order);
  return (
    <ol>
      {stages.map(({ status, reached, at }, index) => (
        <li key={status} aria-current={status === order.status ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
          {index < stages.length - 1 && (
            <span aria-hidden="true" className={cn("absolute top-6 bottom-0 left-3 w-0.5 -translate-x-1/2", stages[index + 1]!.reached ? "bg-primary" : "bg-border")} />
          )}
          <span
            aria-hidden="true"
            className={cn("z-1 flex size-6 shrink-0 items-center justify-center rounded-full border-2", reached ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background")}
          >
            {reached && (status === "CANCELLED" ? <X className="size-3.5" /> : <Check className="size-3.5" />)}
          </span>
          <span className={cn("flex-1 leading-6", status === order.status ? "text-lg font-bold" : !reached && "text-muted-foreground")}>{STATUS_NAMES[status]}</span>
          <span className={cn("leading-6 tabular-nums", !reached && "text-muted-foreground")}>
            {at && `${reached ? "" : "about "}${clockTime(at)}`}
          </span>
        </li>
      ))}
    </ol>
  );
}
