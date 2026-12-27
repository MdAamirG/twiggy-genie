import { describe, expect, test } from "vitest";
import { minutesAt, realTime } from "./simulation.ts";

const placed_at = new Date("2026-12-27T12:00:00+05:30");
const SPEEDS = [0.5, 1, 3, 7, 12, 60, 1000];
const PREPS = [1, 10, 17, 30];

describe.each(SPEEDS)("at SIM_SPEED %d", (simSpeed) => {
  test.each(PREPS)("%d minutes of cooking last at least 90 real seconds, and as long as they should", (prep_minutes) => {
    const order = { placed_at, prep_minutes };
    const cooking = realTime(order, 2 + prep_minutes, simSpeed).getTime() - realTime(order, 2, simSpeed).getTime();
    expect(cooking).toBeGreaterThanOrEqual(90_000);
    expect(Math.abs(cooking - Math.max(90_000, (prep_minutes * 60_000) / simSpeed))).toBeLessThanOrEqual(1);
  });

  test.each(PREPS)("with %d minutes of cooking, minutes and real times agree, and never run backwards", (prep_minutes) => {
    const order = { placed_at, prep_minutes };
    let before = -1;
    for (let minute = 0; minute <= prep_minutes + 40; minute += 0.5) {
      const at = realTime(order, minute, simSpeed);
      expect(at.getTime()).toBeGreaterThan(before);
      before = at.getTime();
      // A real time is rounded up to a millisecond, which is up to a sixtieth of a minute at 1000×.
      const passed = minutesAt(order, at, simSpeed);
      expect(passed).toBeGreaterThanOrEqual(minute - 1e-9);
      expect(passed).toBeLessThanOrEqual(minute + simSpeed / 60_000 + 1e-9);
    }
  });
});

test("nothing has passed before the order was placed, by another server's clock", () => {
  expect(minutesAt({ placed_at, prep_minutes: 10 }, new Date(placed_at.getTime() - 5000), 12)).toBe(0);
});
