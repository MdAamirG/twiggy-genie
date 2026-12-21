import { expect, test } from "vitest";
import { isWithinHours } from "./hours.ts";

test.each([
  ["10:00-23:00", "10:00", true],
  ["10:00-23:00", "22:59", true],
  ["10:00-23:00", "23:00", false],
  ["10:00-23:00", "03:00", false],
  ["18:00-02:00", "18:00", true],
  ["18:00-02:00", "01:59", true],
  ["18:00-02:00", "02:00", false],
  ["18:00-02:00", "12:00", false],
])("%s at %s IST: %s", (hours, time, open) => {
  expect(isWithinHours(hours, new Date(`2026-12-22T${time}:00+05:30`))).toBe(open);
});
