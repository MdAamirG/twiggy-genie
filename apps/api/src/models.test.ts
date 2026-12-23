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
  const slow = spaced(() => model, 600)(); // one every 100 ms
  const ask = () => streamText({ model: slow, prompt: "hi", maxRetries: 0, onError: () => {} }).consumeStream();
  const from = performance.now(); // not from the first start, which may itself be late on a busy machine
  await Promise.all([ask(), ask(), ask()]);

  expect(starts).toHaveLength(3);
  expect(starts[1]! - from).toBeGreaterThanOrEqual(99);
  expect(starts[2]! - from).toBeGreaterThanOrEqual(199);
});

describe("withFallback", () => {
  const clock = { now: 0 };
  const turns = (models: { model: MockLanguageModelV4 }[]) =>
    withFallback(
      models.map(({ model }) => model),
      { firstMs: 200, lastFirstMs: 600, stepMs: 1000, now: () => clock.now },
    );
  const fallback = (...models: { model: MockLanguageModelV4 }[]) => turns(models)();
  const ask = async (model: ReturnType<ReturnType<typeof withFallback>>, abortSignal?: AbortSignal) => {
    const result = streamText({ model, prompt: "hi", maxRetries: 0, abortSignal, onError: () => {} });
    let text = "";
    let error: unknown;
    for await (const part of result.stream) {
      if (part.type === "text-delta") text += part.text;
      if (part.type === "error") error = part.error;
    }
    return { text, error, answeredBy: error || abortSignal?.aborted ? undefined : (await result.response).modelId };
  };
  const apiError = (statusCode: number, responseHeaders?: Record<string, string>, message = `HTTP ${statusCode}`) =>
    new APICallError({ message, url: "", requestBodyValues: {}, statusCode, responseHeaders });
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

    test("also when all are being skipped, and one that comes after it is out for the day", async () => {
      const [a, b] = [slow("a", 400), scriptedModel("b")];
      const newTurn = turns([a, b]);
      const answer = a.model.doStream;
      a.model.doStream = () => Promise.reject(apiError(503));
      b.script.push({ error: apiError(429, undefined, "Please retry in 9h0m0s.") });
      expect((await ask(newTurn())).error).toBeDefined();
      a.model.doStream = answer;
      expect((await ask(newTurn())).answeredBy).toBe("a");
      expect(b.requests).toHaveLength(1);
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
    const newTurn = turns([a, b]);
    a.script.push({ error: apiError(429) }, { error: apiError(429, { "retry-after": "600" }) });
    await ask(newTurn());
    clock.now += 89_000;
    await ask(newTurn());
    expect(a.requests).toHaveLength(1);
    clock.now += 1_000;
    await ask(newTurn());
    expect(a.requests).toHaveLength(2);
    clock.now += 599_000;
    await ask(newTurn());
    expect(a.requests).toHaveLength(2);
    clock.now += 1_000;
    expect((await ask(newTurn())).answeredBy).toBe("a");
  });

  describe("the first model is left before it reaches its limit (D92)", () => {
    const LIMIT = 14; // of 15
    const answers = (name: string) => {
      const model = scriptedModel(name);
      model.script.push(...Array.from({ length: 100 }, () => ({ text: `from ${name}` })));
      return model;
    };
    const askTimes = async (model: () => ReturnType<ReturnType<typeof withFallback>>, times: number) => {
      const by: (string | undefined)[] = [];
      for (let n = 0; n < times; n++) by.push((await ask(model())).answeredBy);
      return by;
    };

    test("every turn starts with the first model, however many it has had, until it is nearly at its limit", async () => {
      const newTurn = turns([answers("a"), answers("b")]);
      expect(await askTimes(newTurn, LIMIT + 2)).toEqual([...Array.from({ length: LIMIT }, () => "a"), "b", "b"]);
      clock.now += 60_000;
      expect(await askTimes(newTurn, 2)).toEqual(["a", "a"]);
    });

    test("a turn that had to change stays with the second model, also when the first is free again", async () => {
      const newTurn = turns([answers("a"), answers("b")]);
      await askTimes(newTurn, LIMIT);
      const turn = newTurn();
      expect(await askTimes(() => turn, 1)).toEqual(["b"]);
      clock.now += 60_000;
      expect(await askTimes(() => turn, 1)).toEqual(["b"]);
      expect(await askTimes(newTurn, 1)).toEqual(["a"]);
    });

    test("a model never gets more than 14 requests in any 60 seconds: the turn goes on with another one", async () => {
      const [a, b] = [answers("a"), answers("b")];
      const newTurn = turns([a, b]);
      const turn = newTurn();
      expect(await askTimes(() => turn, LIMIT + 1)).toEqual([...Array.from({ length: LIMIT }, () => "a"), "b"]);
      clock.now += 59_999;
      expect(await askTimes(newTurn, 1)).toEqual(["b"]);
      clock.now += 1;
      expect(await askTimes(newTurn, 1)).toEqual(["a"]);
      expect(log).not.toHaveBeenCalled(); // no 429 was needed
    });

    test("turns at the same moment count each other", async () => {
      const [a, b] = [answers("a"), answers("b")];
      const newTurn = turns([a, b]);
      const by = await Promise.all(Array.from({ length: LIMIT * 2 }, () => ask(newTurn())));
      expect(by.filter(({ answeredBy }) => answeredBy === "a")).toHaveLength(LIMIT);
      expect(by.filter(({ answeredBy }) => answeredBy === "b")).toHaveLength(LIMIT);
    });

    test("requests that failed count too", async () => {
      const [a, b] = [answers("a"), answers("b")];
      a.script.unshift(...Array.from({ length: 5 }, () => ({ error: apiError(429, { "retry-after": "1" }) })));
      const newTurn = turns([a, b]);
      for (let n = 0; n < LIMIT; n++, clock.now += 1_000) await ask(newTurn());
      expect((await ask(newTurn())).answeredBy).toBe("b");
      expect(a.requests).toHaveLength(LIMIT);
    });

    test("the last resort answers only once the others are full", async () => {
      const [a, b, last] = [answers("a"), answers("b"), answers("last")];
      const by = await askTimes(turns([a, b, last]), LIMIT * 2 + 1);
      expect(by.slice(0, -1)).not.toContain("last");
      expect(by.at(-1)).toBe("last");
    });

    test("when that fails as well, a full one is asked after all, because the count may be too careful", async () => {
      const [a, last] = [answers("a"), scriptedModel("last")];
      const newTurn = turns([a, last]);
      await askTimes(newTurn, LIMIT);
      last.script.push({ error: apiError(503) });
      expect((await ask(newTurn())).answeredBy).toBe("a");
    });
  });

  test.each([
    ["a minute's limit", "Please retry in 21.5s.", 22_000],
    ["a minute's limit, nearly over", "Please retry in 432ms.", 1_000],
    ["a minute's limit, nearly over, with a fraction", "Please retry in 836.04ms.", 1_000],
    ["a day's limit", "Quota exceeded. Please retry in 16h51m55.94s.", (16 * 3600 + 51 * 60 + 56) * 1000],
  ])("%s: Google says in the message when to come back", async (_name, message, wait) => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    const newTurn = turns([a, b]);
    a.script.push({ error: apiError(429, undefined, message) });
    await ask(newTurn());
    clock.now += wait - 1_000;
    await ask(newTurn());
    expect(a.requests).toHaveLength(1);
    clock.now += 1_000;
    await ask(newTurn());
    expect(a.requests).toHaveLength(2);
  });

  test("when all are being skipped, the one that is back soonest goes first, and is no longer skipped once it answers", async () => {
    const [a, b] = [scriptedModel("a"), scriptedModel("b")];
    const newTurn = turns([a, b]);
    a.script.push({ error: apiError(429, undefined, "Please retry in 9h0m0s.") });
    b.script.push({ error: apiError(503) }, { text: "Hello." }, { text: "Hello again." });
    await ask(newTurn());
    expect((await ask(newTurn())).answeredBy).toBe("b");
    expect((await ask(newTurn())).answeredBy).toBe("b");
    expect(a.requests).toHaveLength(1);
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
