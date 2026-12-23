import { streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { expect, test } from "vitest";
import { spaced } from "./models.ts";

test("LLM_RPM spaces requests evenly, also those that arrive together", async () => {
  const starts: number[] = [];
  const model = new MockLanguageModelV4({
    doStream: () => {
      starts.push(performance.now());
      return Promise.reject(new Error("only the start matters"));
    },
  });
  const slow = spaced(model, 600); // one every 100 ms
  const ask = () => streamText({ model: slow, prompt: "hi", maxRetries: 0, onError: () => {} }).consumeStream();
  const from = performance.now(); // not from the first start, which may itself be late on a busy machine
  await Promise.all([ask(), ask(), ask()]);

  expect(starts).toHaveLength(3);
  expect(starts[1]! - from).toBeGreaterThanOrEqual(99);
  expect(starts[2]! - from).toBeGreaterThanOrEqual(199);
});
