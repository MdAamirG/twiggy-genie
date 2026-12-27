import { Check, ShieldCheck, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { VegMark } from "@/components/veg-mark";

/** Green is only for what keeps the user safe (D128): the allergens that aren't in it. */
export const WhyChips = ({ why, warnings = [], label = "Why this fits you" }: { why: string[]; warnings?: string[]; label?: string }) =>
  why.length + warnings.length > 0 && (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {warnings.map((warning) => (
        <li key={warning}>
          <Badge tone="warn">
            <TriangleAlert aria-hidden="true" /> {warning}
          </Badge>
        </li>
      ))}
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
