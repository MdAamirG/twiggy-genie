import { APICallError, streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import { spaced, withFallback } from "./models.ts";
import { scriptedModel } from "./testing.ts";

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

describe("withFallback", () => {
  const clock = { now: 0 };
  const fallback = (...models: { model: MockLanguageModelV4 }[]) =>
    withFallback(
      models.map(({ model }) => model),
      { firstMs: 200, lastFirstMs: 600, stepMs: 1000, now: () => clock.now },
    );
  const ask = async (model: ReturnType<typeof withFallback>, abortSignal?: AbortSignal) => {
    const result = streamText({ model, prompt: "hi", maxRetries: 0, abortSignal, onError: () => {} });
    let text = "";
    let error: unknown;
    for await (const part of result.stream) {
      if (part.type === "text-delta") text += part.text;
      if (part.type === "error") error = part.error;
    }
    return { text, error, answeredBy: error || abortSignal?.aborted ? undefined : (await result.response).modelId };
  };
  const apiError = (statusCode: number, responseHeaders?: Record<string, string>) =>
    new APICallError({ message: `HTTP ${statusCode}`, url: "", requestBodyValues: {}, statusCode, responseHeaders });
  /** Sends `parts` and then nothing, whatever happens to the request. */
  const hanging = (...parts: object[]) =>
    ({ model: new MockLanguageModelV4({ modelId: "hanging", doStream: { stream: new ReadableStream({ start: (c) => parts.forEach((part) => c.enqueue(part as never)) }) } }) });

  let log: MockInstance;
  beforeEach(() => {
    clock.now += 3_600_000;
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => void log.mockRestore());

  test("the first model answers as long as it can, and the reply names it", async () => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    a.script.push({ text: "Hello there." });
    expect(await ask(fallback(a, b))).toEqual({ text: "Hello there.", error: undefined, answeredBy: "a" });
    expect(b.requests).toHaveLength(0);
  });

  test.each([429, 500, 503, 404])("after HTTP %i the next model answers", async (status) => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    a.script.push({ error: apiError(status) });
    b.script.push({ text: "Hello." });
    expect(await ask(fallback(a, b))).toMatchObject({ text: "Hello.", answeredBy: "b" });
  });

  test("words are passed on as they come, but a tool call only once the step is complete", async () => {
    let send!: ReadableStreamDefaultController<never>;
    const model = fallback({ model: new MockLanguageModelV4({ doStream: { stream: new ReadableStream({ start: (c) => void (send = c) }) } }) });
    const { stream } = await (async () => {
      const opened = model.doStream({ prompt: [] });
      send.enqueue({ type: "text-start", id: "1" } as never);
      send.enqueue({ type: "text-delta", id: "1", delta: "Your " } as never);
      return opened; // resolves although the model isn't done
    })();
    const reader = stream.getReader();
    const next = async () => (await reader.read()).value as { type: string };
    expect([await next(), await next()]).toMatchObject([{ type: "text-start" }, { delta: "Your " }]);

    send.enqueue({ type: "tool-call", toolCallId: "c", toolName: "t", input: "{}" } as never);
    send.enqueue({ type: "text-delta", id: "1", delta: "cart" } as never);
    expect(await next()).toMatchObject({ delta: "cart" }); // the call is held back
    send.enqueue({ type: "finish", finishReason: { unified: "tool-calls" }, usage: {} } as never);
    expect([await next(), await next(), await next()]).toMatchObject([{ type: "tool-call" }, { type: "response-metadata" }, { type: "finish" }]);
  });

  test("a model that breaks off after some words says so, drops its tool call, and is skipped the next time", async () => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    const model = fallback(a, b);
    a.script.push({ text: "Your cart has one", calls: [["add_to_cart", {}]], breaks: true });
    const { stream } = await model.doStream({ prompt: [] });
    const types = [];
    for await (const part of stream) types.push(part.type);
    expect(types.at(-1)).toBe("error");
    expect(types).not.toContain("tool-call");
    expect(b.requests).toHaveLength(0); // the words are out, so whoever shows them must clear them first

    b.script.push({ text: "Your cart has two dosas." });
    expect(await ask(model)).toMatchObject({ text: "Your cart has two dosas.", answeredBy: "b" });
  });

  test("one that breaks off before any words is replaced without a trace", async () => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    a.script.push({ calls: [["add_to_cart", {}]], breaks: true });
    b.script.push({ text: "Hello." });
    expect(await ask(fallback(a, b))).toEqual({ text: "Hello.", error: undefined, answeredBy: "b" });
  });

  test("so is one whose stream just ends", async () => {
    const cut = { model: new MockLanguageModelV4({ doStream: { stream: new ReadableStream({ start: (c) => { c.enqueue({ type: "text-start", id: "1" }); c.close(); } }) } }) };
    const b = scriptedModel("b");
    b.script.push({ text: "Whole." });
    expect((await ask(fallback(cut, b))).text).toBe("Whole.");
  });

  test("a model that hasn't started in time is given up on, also if all it sent is that the stream is open", async () => {
    const b = scriptedModel("b");
    b.script.push({ text: "Hello." });
    const started = performance.now();
    expect((await ask(fallback(hanging({ type: "stream-start", warnings: [] }), b))).text).toBe("Hello.");
    expect(performance.now() - started).toBeLessThan(700);
  });

  describe("the last one left to try gets longer to start, because after it there is only \"busy\"", () => {
    /** Answers after `ms`. */
    const slow = (modelId: string, ms: number) => {
      const parts = [{ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "At last." }, { type: "text-end", id: "1" }, { type: "finish", finishReason: { unified: "stop" }, usage: { inputTokens: {}, outputTokens: {} } }];
      const stream = () => new ReadableStream({ start: (c) => void setTimeout(() => { parts.forEach((part) => c.enqueue(part)); c.close(); }, ms) });
      return { model: new MockLanguageModelV4({ modelId, doStream: () => Promise.resolve({ stream: stream() }) }) };
    };

    test("the last is waited for, and the ones before it aren't", async () => {
      expect(await ask(fallback(slow("a", 400), slow("b", 400)))).toEqual({ text: "At last.", error: undefined, answeredBy: "b" });
    });

    test("also when the others are being skipped, or there is only one", async () => {
      const a = scriptedModel("a");
      a.script.push({ error: apiError(429) });
      const model = fallback(a, slow("b", 400));
      await ask(model);
      expect((await ask(model)).answeredBy).toBe("b");
      expect((await ask(fallback(slow("only", 400)))).answeredBy).toBe("only");
    });

    test("but not for ever", async () => {
      const started = performance.now();
      expect((await ask(fallback(hanging()))).error).toMatchObject({ message: "nothing after 600 ms" });
      expect(performance.now() - started).toBeLessThan(1000);
    });

    test("once it has started, it has as long to finish as any other", async () => {
      const started = performance.now();
      expect((await ask(fallback(hanging({ type: "text-start", id: "1" })))).error).toMatchObject({ message: "not done after 1400 ms" });
      expect(performance.now() - started).toBeGreaterThan(1300);
    });
  });

  test("one that has started gets longer, but not for ever", async () => {
    const b = scriptedModel("b");
    b.script.push({ text: "Hello." });
    const started = performance.now();
    expect((await ask(fallback(hanging({ type: "text-start", id: "1" }), b))).text).toBe("Hello.");
    expect(performance.now() - started).toBeGreaterThan(900);
  });

  test("a failed model is skipped for 90 seconds, and longer if it says so", async () => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    const model = fallback(a, b);
    a.script.push({ error: apiError(429) }, { error: apiError(429, { "retry-after": "600" }) });
    await ask(model);
    clock.now += 89_000;
    await ask(model);
    expect(a.requests).toHaveLength(1);
    clock.now += 1_000;
    await ask(model);
    expect(a.requests).toHaveLength(2);
    clock.now += 599_000;
    await ask(model);
    expect(a.requests).toHaveLength(2);
    clock.now += 1_000;
    expect((await ask(model)).answeredBy).toBe("a");
  });

  test("when all have failed, the error comes through, and the next message tries them again", async () => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    const model = fallback(a, b);
    a.script.push({ error: apiError(429) });
    b.script.push({ error: apiError(503) });
    expect((await ask(model)).error).toMatchObject({ statusCode: 503 });
    a.script.push({ text: "I'm back." });
    expect(await ask(model)).toMatchObject({ text: "I'm back.", answeredBy: "a" });
  });

  test("a turn that is over asks no other model, and doesn't count against this one", async () => {
    const b = scriptedModel("b");
    const [stuck, stop] = [hanging(), new AbortController()];
    const model = fallback(stuck, b);
    setTimeout(() => stop.abort(), 10);
    await ask(model, stop.signal);
    expect(b.requests).toHaveLength(0);
    expect(log).not.toHaveBeenCalled(); // neither was marked as failed
    await ask(model);
    expect(stuck.model.doStreamCalls).toHaveLength(2);
  });
});
