import { setTimeout as sleep } from "node:timers/promises";
import { APICallError, wrapLanguageModel } from "ai";

type Model = ReturnType<typeof wrapLanguageModel>;
type StreamParams = Parameters<Model["doStream"]>[0];
type StreamPart = Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<infer Part> ? Part : never;

/** Sends at most `rpm` requests a minute, evenly spaced, whichever turn they are for. For local runs, which must stay under a quota (D57). */
export function spaced(newTurn: () => Model, rpm: number) {
  let next = 0;
  return () =>
    wrapLanguageModel({
      model: newTurn(),
      middleware: {
        specificationVersion: "v4",
        wrapStream: async ({ doStream, params }) => {
          const now = performance.now();
          const start = Math.max(now, next);
          next = start + 60_000 / rpm;
          await sleep(start - now, undefined, { signal: params.abortSignal });
          return doStream();
        },
      },
    });
}

/** What a stream may send before the model has said anything. */
const PREAMBLE = ["stream-start", "response-metadata", "ping", "raw"];

/**
 * One step of one model. Words come out as the model writes them; its tool calls wait until the step is complete, so one that was cut
 * off is never run. Throws if the model fails.
 */
async function* stepOf(model: Model, params: StreamParams, firstMs: number, stepMs: number): AsyncGenerator<StreamPart, void> {
  const stop = new AbortController();
  const abortSignal = AbortSignal.any([stop.signal, ...(params.abortSignal ? [params.abortSignal] : [])]);
  abortSignal.throwIfAborted();
  // Raced against every wait, because a request that hangs may ignore the signal too.
  const stopped = new Promise<never>((_, reject) => abortSignal.addEventListener("abort", () => reject(abortSignal.reason as Error)));
  stopped.catch(() => {});
  const first = setTimeout(() => stop.abort(new Error(`nothing after ${firstMs} ms`)), firstMs);
  const step = setTimeout(() => stop.abort(new Error(`not done after ${stepMs} ms`)), stepMs);
  try {
    const { stream } = await Promise.race([model.doStream({ ...params, abortSignal }), stopped]);
    const reader = stream.getReader();
    const calls: StreamPart[] = [];
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), stopped]);
      if (done) throw new Error("the reply broke off");
      if (value.type === "error") throw value.error;
      if (value.type === "finish" && value.finishReason.unified === "error") throw new Error("the reply ended in an error");
      if (!PREAMBLE.includes(value.type)) clearTimeout(first);
      if (value.type === "finish") {
        yield* calls;
        yield { type: "response-metadata", modelId: model.modelId };
        yield value;
        return;
      }
      if (value.type.startsWith("tool-")) calls.push(value);
      else yield value;
    }
  } finally {
    clearTimeout(first);
    clearTimeout(step);
    stop.abort(); // also closes the connection of a model that was given up on
  }
}

/** Google allows 15 requests a minute for each model (D35). One is left over, because a restart forgets the count. */
const PER_MINUTE = 14;

/** How long to leave a model that failed. Google writes it in the message ("Please retry in 16h51m55.9s"), others in a header. */
function pauseMs(error: unknown, usual: number) {
  if (!APICallError.isInstance(error)) return usual;
  const [, h = 0, m = 0, s = 0, ms = 0] = /retry in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?(?:([\d.]+)ms)?/i.exec(error.message) ?? [];
  const seconds = Math.ceil(Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000) || Number(error.responseHeaders?.["retry-after"]) || 0;
  return seconds > 0 ? seconds * 1000 : usual;
}

/**
 * One model made of several (D35, D69, D92). Gives a new one for each turn. The first `shared` models share the turns: a turn begins
 * with the one that had the fewest requests in the last minute, and stays with it. The others are for when those can't answer. A
 * model is left before it reaches its limit.
 *
 * If one fails before it has said a word, the next does the step instead. After that the step ends in an error: whoever shows the
 * words must clear them and ask again, and then gets the next model. The last one left to try gets `lastFirstMs` to start, because a
 * slow answer is better than none.
 */
export function withFallback(models: Model[], { shared = 1, firstMs = 10_000, lastFirstMs = 25_000, stepMs = 20_000, skipMs = 90_000, now = Date.now } = {}) {
  const skippedUntil = new Map<Model, number>();
  const asked = new Map<Model, number[]>(models.map((model) => [model, []]));

  const isSkipped = (model: Model) => (skippedUntil.get(model) ?? 0) > now();
  const lastMinute = (model: Model) => {
    const recent = asked.get(model)!.filter((at) => at > now() - 60_000);
    asked.set(model, recent);
    return recent.length;
  };

  function skip(model: Model, error: unknown) {
    skippedUntil.set(model, now() + pauseMs(error, skipMs));
    console.error(`Genie: ${model.modelId} failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }

  /** Best first. A full one comes last, but isn't left out: the count is careful, and after it there is only "busy". */
  function inOrder(left: Model[], current: Model | undefined) {
    const rank = (model: Model) => {
      const count = lastMinute(model);
      const isShared = models.indexOf(model) < shared;
      return [count >= PER_MINUTE ? 1 : 0, model === current ? 0 : 1, isShared ? 0 : 1, isShared ? count : 0];
    };
    const ranks = new Map(left.map((model) => [model, rank(model)]));
    return left.sort((a, b) => ranks.get(a)!.map((value, at) => value - ranks.get(b)![at]!).find((difference) => difference !== 0) ?? 0);
  }

  return () => {
    /** The model that did this turn's last step. */
    let current: Model | undefined;
    return wrapLanguageModel({
      model: models[0]!,
      middleware: {
        specificationVersion: "v4",
        wrapStream: async ({ params }) => {
          const ready = models.filter((model) => !isSkipped(model));
          const back = (model: Model) => skippedUntil.get(model) ?? 0;
          // One that is out for the day would only take the longer wait from the last one that can answer.
          const soon = models.filter((model) => back(model) - now() <= skipMs);
          const left = new Set(ready.length > 0 ? ready : (soon.length > 0 ? soon : models).toSorted((a, b) => back(a) - back(b)));
          let last: unknown;
          while (left.size > 0) {
            // Chosen again after each failure, because other turns have gone on in the meantime.
            const model = (ready.length > 0 ? inOrder([...left], current) : [...left])[0]!;
            left.delete(model);
            asked.get(model)!.push(now()); // before anything is awaited, so that turns at the same moment count each other
            const longer = left.size === 0 ? lastFirstMs - firstMs : 0;
            const step = stepOf(model, params, firstMs + longer, stepMs + longer);
            const opening: StreamPart[] = [];
            try {
              // Up to the first word, or to the end of a step without any.
              for (let part = await step.next(); !part.done; part = await step.next()) {
                opening.push(part.value);
                if (part.value.type === "text-delta") break;
              }
            } catch (error) {
              if (params.abortSignal?.aborted) throw error;
              skip(model, error);
              last = error;
              continue;
            }
            current = model;
            skippedUntil.delete(model);
            const whole = async function* (): AsyncGenerator<StreamPart> {
              yield* opening;
              try {
                yield* step;
              } catch (error) {
                if (!params.abortSignal?.aborted) skip(model, error);
                yield { type: "error", error };
              }
            };
            return { stream: ReadableStream.from<StreamPart>(whole()) };
          }
          throw last;
        },
      },
    });
  };
}
