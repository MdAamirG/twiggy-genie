import type { restaurants } from "@twiggy/db";
import type { Context } from "./context.ts";

const IST_OFFSET_MIN = 330;

/** Whether `now` falls inside hours like "10:00-23:00" or, overnight, "18:00-02:00". Always in IST. */
export function isWithinHours(openHours: string, now: Date): boolean {
  const [open, close] = openHours.split("-").map((time) => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours! * 60 + minutes!;
  }) as [number, number];
  const time = (now.getUTCHours() * 60 + now.getUTCMinutes() + IST_OFFSET_MIN) % (24 * 60);
  return open < close ? time >= open && time < close : time >= open || time < close;
}

/** ISO 8601 with India's offset, so that nobody has to convert it to say it. */
export const istTime = (time: Date) =>
  `${new Date(time.getTime() + IST_OFFSET_MIN * 60_000).toISOString().slice(0, 19)}+05:30`;

/** Whether a restaurant can take an order now (D8). The only place this is decided. */
export const isOrderable = (
  { is_open, open_hours }: Pick<typeof restaurants.$inferSelect, "is_open" | "open_hours">,
  { now, enforceOpenHours }: Pick<Context, "now" | "enforceOpenHours">,
) => is_open && (!enforceOpenHours || isWithinHours(open_hours, now));
