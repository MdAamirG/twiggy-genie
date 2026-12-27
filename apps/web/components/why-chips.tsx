import { Check, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { VegMark } from "@/components/veg-mark";

/** Green is only for what keeps the user safe (D128): the allergens that aren't in it. */
export const WhyChips = ({ why, label = "Why this fits you" }: { why: string[]; label?: string }) =>
  why.length > 0 && (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {why.map((reason) => {
        const safe = reason.startsWith("No ");
        return (
          <li key={reason}>
            <Badge tone={safe ? "success" : "neutral"}>
              {safe ? <ShieldCheck aria-hidden="true" /> : reason === "Veg" ? <span aria-hidden="true" className="contents"><VegMark type="veg" /></span> : <Check aria-hidden="true" strokeWidth={3} />}
              {reason}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
