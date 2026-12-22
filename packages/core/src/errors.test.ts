import { expect, test, vi } from "vitest";
import { toAppError } from "./errors.ts";

test("a failed query is logged without its values, which can hold a password hash", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const failed = new Error("Failed query: insert into users params: $argon2id$secret", { cause: new Error("connection lost") });

  expect(toAppError(failed).code).toBe("INTERNAL_ERROR");
  const logged = log.mock.calls.flat().map(String).join();
  log.mockRestore();
  expect(logged).toContain("connection lost");
  expect(logged).not.toContain("secret");
});
