import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export const WhyChips = ({ why, label = "Why this fits you" }: { why: string[]; label?: string }) =>
  why.length > 0 && (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {why.map((reason) => (
        <li key={reason}>
          <Badge tone="success">
            <Check aria-hidden="true" strokeWidth={3} />
            {reason}
          </Badge>
        </li>
      ))}
    </ul>
  );
