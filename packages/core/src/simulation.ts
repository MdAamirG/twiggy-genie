import type { orders } from "@twiggy/db";
import { istTime } from "./hours.ts";

type Row = typeof orders.$inferSelect;
type Timed = Pick<Row, "placed_at" | "prep_minutes">;

/** Placing and accepting. These come out of the handover in travel_minutes, so that delivery is when the ETA said. */
export const COOKING_STARTS = 2;
/** Cooking never takes less than this in real time, or there would be no time to cancel at a high SIM_SPEED (D124). */
const MIN_COOKING_MS = 90_000;

const cookingMs = (prep_minutes: number, simSpeed: number) => Math.max(MIN_COOKING_MS, (prep_minutes * 60_000) / simSpeed);

/**
 * The real moment a delivery minute falls on. `simSpeed` of them pass in a real one (D44), except during cooking when that would be
 * over too soon. Rounded up to a millisecond, so that no stage is early.
 */
export function realTime({ placed_at, prep_minutes }: Timed, minute: number, simSpeed: number) {
  const cooked = Math.min(Math.max(minute - COOKING_STARTS, 0), prep_minutes);
  const cooking = prep_minutes > 0 ? (cooked * cookingMs(prep_minutes, simSpeed)) / prep_minutes : 0;
  return new Date(placed_at.getTime() + Math.ceil(((minute - cooked) * 60_000) / simSpeed + cooking));
}

/** The delivery minute at a real moment. Never negative, even if this server's clock is slightly behind the one that placed the order. */
export function minutesAt({ placed_at, prep_minutes }: Timed, moment: Date, simSpeed: number) {
  const passed = Math.max(0, moment.getTime() - placed_at.getTime());
  const cooking = Math.min(Math.max(passed - (COOKING_STARTS * 60_000) / simSpeed, 0), cookingMs(prep_minutes, simSpeed));
  return ((passed - cooking) * simSpeed) / 60_000 + (cooking * prep_minutes) / cookingMs(prep_minutes, simSpeed);
}

/** When an order is delivered, in India time. */
export const arrivalOf = (order: Timed & Pick<Row, "travel_minutes">, simSpeed: number) =>
  istTime(realTime(order, order.prep_minutes + order.travel_minutes, simSpeed));

/** For a result's `simulation_note`. Empty when orders move in real time. */
export const simulationNote = ({ prep_minutes }: Pick<Row, "prep_minutes">, simSpeed: number) => {
  if (simSpeed <= 1) return {};
  const slowed = cookingMs(prep_minutes, simSpeed) > (prep_minutes * 60_000) / simSpeed;
  const pace = slowed
    ? `except that cooking takes at least ${MIN_COOKING_MS / 1000} real seconds, so that there is time to cancel. The delivery time allows for that.`
    : `so ${simSpeed} of these minutes pass in one real minute.`;
  return { simulation_note: `This is a simulation: orders move ${simSpeed}× faster than real time, ${pace}` };
};
