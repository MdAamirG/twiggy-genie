import type { orders } from "@twiggy/db";
import { istTime } from "./hours.ts";

/** The real moment a delivery minute falls on. `simSpeed` of them pass in a real one (D44). */
export const realTime = (placedAt: Date, minute: number, simSpeed: number) =>
  new Date(placedAt.getTime() + (minute * 60_000) / simSpeed);

/** When an order is delivered, in India time. */
export const arrivalOf = (
  { placed_at, prep_minutes, travel_minutes }: Pick<typeof orders.$inferSelect, "placed_at" | "prep_minutes" | "travel_minutes">,
  simSpeed: number,
) => istTime(realTime(placed_at, prep_minutes + travel_minutes, simSpeed));

/** For a result's `simulation_note`. Empty when orders move in real time. */
export const simulationNote = (simSpeed: number) =>
  simSpeed > 1
    ? {
        simulation_note: `This is a simulation: orders move ${simSpeed}× faster than real time, so ${simSpeed} of these minutes pass in one real minute.`,
      }
    : {};
