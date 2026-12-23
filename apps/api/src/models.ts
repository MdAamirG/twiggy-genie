import { setTimeout as sleep } from "node:timers/promises";
import { APICallError, wrapLanguageModel } from "ai";

type Model = ReturnType<typeof wrapLanguageModel>;
type StreamParams = Parameters<Model["doStream"]>[0];
type StreamPart = Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<infer Part> ? Part : never;

/** Sends the model at most `rpm` requests a minute, evenly spaced. For local eval runs, which must stay under the quota (D57). */
export function spaced(model: Model, rpm: number) {
  let next = 0;
  return wrapLanguageModel({
    model,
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

/**
 * One model made of several, tried in this order (D35, D69). If one fails before it has said a word, the next does the step instead.
 * After that the step ends in an error: whoever shows the words must clear them and ask again, and then gets the next model.
 * The last one left to try gets `lastFirstMs` to start, because a slow answer is better than none.
 */
export function withFallback(models: Model[], { firstMs = 10_000, lastFirstMs = 25_000, stepMs = 20_000, skipMs = 90_000, now = Date.now } = {}) {
  const skippedUntil = new Map<Model, number>();

  function skip(model: Model, error: unknown) {
    const seconds = APICallError.isInstance(error) ? Number(error.responseHeaders?.["retry-after"]) || 0 : 0;
    skippedUntil.set(model, now() + Math.max(skipMs, seconds * 1000));
    console.error(`Genie: ${model.modelId} failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }

  return wrapLanguageModel({
    model: models[0]!,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ params }) => {
        const ready = models.filter((model) => (skippedUntil.get(model) ?? 0) <= now());
        const toTry = ready.length > 0 ? ready : models;
        let last: unknown;
        for (const model of toTry) {
          const longer = model === toTry.at(-1) ? lastFirstMs - firstMs : 0;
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
}
