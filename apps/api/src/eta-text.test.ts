// What the web app says about delivery times (D129), checked against the clock that moves the orders.
import { expect, test } from "vitest";
import dishes from "../../../data/dishes.json" with { type: "json" };
import { realTime } from "../../../packages/core/src/simulation.ts";
import { arrivalText, demoMinutes } from "../../web/lib/eta.ts";

const PREPS = [...new Set(dishes.map(({ prep_minutes }) => prep_minutes))];
const placed_at = new Date("2026-12-27T12:00:00Z");

test.each([2, 3, 12, 20])("at %i times the speed, the minutes shown are within one of the order's own", (simSpeed) => {
  for (const prep_minutes of PREPS) {
    for (const travel of [6, 12, 20, 45]) {
      const eta = prep_minutes + travel;
      const real = (realTime({ placed_at, prep_minutes }, eta, simSpeed).getTime() - placed_at.getTime()) / 60_000;
      expect(Math.abs(demoMinutes(eta, simSpeed) - real), `${prep_minutes} + ${travel}`).toBeLessThanOrEqual(1.25);
    }
  }
});

test("both times are given, and only one in real time or from an older API", () => {
  expect(arrivalText(36, 12)).toBe("About 36 min (about 3 min in this demo)");
  expect(arrivalText(39, 12)).toBe("About 39 min (about 3 min in this demo)"); // rounded, not rounded up
  expect(arrivalText(42, 12)).toBe("About 42 min (about 4 min in this demo)");
  expect(arrivalText(36, 3)).toBe("About 36 min (about 12 min in this demo)");
  expect(arrivalText(36, 1)).toBe("About 36 min");
  expect(arrivalText(36)).toBe("About 36 min");
});
