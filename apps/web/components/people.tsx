import { cn } from "cn";
import { UsersRound } from "lucide-react";
import { DishPhoto } from "@/components/dish-photo";
import { Badge } from "@/components/ui/badge";
import { rupees } from "@/lib/cart";
import { type Person, shortName } from "@/lib/people";

const AVATARS = ["bg-primary text-primary-foreground", "bg-highlight text-highlight-foreground", "bg-info-soft text-info", "bg-secondary text-secondary-foreground", "bg-warn-soft text-warn"];

/** Someone's initial. The index is their place in the group, so that they keep their colour. */
export const Avatar = ({ name, index, small }: { name: string; index: number; small?: boolean }) => (
  <span className={cn("grid shrink-0 place-items-center rounded-full border-2 border-card font-bold", small ? "type-caption size-8" : "size-10", AVATARS[index % AVATARS.length])}>
    <span aria-hidden="true">{shortName(name)[0]?.toUpperCase() ?? "?"}</span>
    <span className="sr-only">{name}</span>
  </span>
);

export const GroupBadge = () => (
  <Badge>
    <UsersRound aria-hidden="true" /> Group order
  </Badge>
);

const MOST_AVATARS = 5;

/** Who was in a group order, the host first. */
export const PeopleRow = ({ people }: { people: Person[] }) => (
  <div className="flex items-center gap-2 py-1">
    <ul aria-label="Who ordered" className="flex -space-x-2">
      {people.slice(0, MOST_AVATARS).map(({ name, is_you }, index) => (
        <li key={index}>
          <Avatar name={is_you ? `${name} (you)` : name} index={index} small />
        </li>
      ))}
    </ul>
    <span className="type-small text-muted-foreground">{people.length} people</span>
  </div>
);

/** The dishes of a group order by person, and the one bill for all of them. */
export const PeopleLines = ({ people, total }: { people: Person[]; total: number }) => (
  <>
    <ul className="divide-y">
      {people.map(({ name, is_you, lines, subtotal }, index) => (
        <li key={index} className="py-4 first:pt-0">
          <div className="flex items-center gap-3">
            <Avatar name={name} index={index} small />
            <h3 className="type-h4 min-w-0 flex-1 break-words">{is_you ? "You" : shortName(name)}</h3>
            <span className="type-small text-muted-foreground">
              Subtotal <span className="type-figure text-foreground">{rupees(subtotal)}</span>
            </span>
          </div>
          {lines.length === 0 && <p className="type-small mt-1 pl-11 text-muted-foreground">No dishes</p>}
          <ul>
            {lines.map((line) => (
              <li key={line.dish_id} className="flex items-center gap-3 pt-3 sm:pl-11">
                <DishPhoto name={line.name} sizes="48px" className="size-12 rounded-sm" />
                <span className="min-w-0 flex-1 font-semibold break-words">
                  {line.quantity} × {line.name}
                </span>
                <span className="type-figure shrink-0">{rupees(line.line_total)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
    <p className="flex items-baseline justify-between border-t border-dashed border-input/60 pt-4">
      <span className="type-h4">Total for everyone</span>
      <span className="type-figure text-[1.953rem] leading-none">{rupees(total)}</span>
    </p>
  </>
);
