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
 * One model made of several, tried in this order (D35, D69). A step is passed on only once it is complete, so if a model fails
 * halfway, its text is never shown, its calls are never run, and the next model does the step from the start.
 */
export function withFallback(models: Model[], { firstMs = 10_000, stepMs = 20_000, skipMs = 90_000, now = Date.now } = {}) {
  const skippedUntil = new Map<Model, number>();

  async function attempt(model: Model, params: StreamParams) {
    const stop = new AbortController();
    const abortSignal = AbortSignal.any([stop.signal, ...(params.abortSignal ? [params.abortSignal] : [])]);
    abortSignal.throwIfAborted();
    // Raced against every wait, because a request that hangs may ignore the signal too.
    const stopped = new Promise<never>((_, reject) => abortSignal.addEventListener("abort", () => reject(abortSignal.reason as Error)));
    const first = setTimeout(() => stop.abort(new Error(`nothing after ${firstMs} ms`)), firstMs);
    const step = setTimeout(() => stop.abort(new Error(`not done after ${stepMs} ms`)), stepMs);
    try {
      const { stream, ...result } = await Promise.race([model.doStream({ ...params, abortSignal }), stopped]);
      const reader = stream.getReader();
      const parts: StreamPart[] = [];
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), stopped]);
        if (done) throw new Error("the reply broke off");
        if (value.type === "error") throw value.error;
        if (value.type === "finish" && value.finishReason.unified === "error") throw new Error("the reply ended in an error");
        if (!PREAMBLE.includes(value.type)) clearTimeout(first);
        if (value.type === "finish") parts.push({ type: "response-metadata", modelId: model.modelId });
        parts.push(value);
        if (value.type === "finish") return { ...result, stream: ReadableStream.from<StreamPart>(parts) };
      }
    } finally {
      clearTimeout(first);
      clearTimeout(step);
      stop.abort(); // also closes the connection of a model that was given up on
    }
  }

  return wrapLanguageModel({
    model: models[0]!,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ params }) => {
        const ready = models.filter((model) => (skippedUntil.get(model) ?? 0) <= now());
        let last: unknown;
        for (const model of ready.length > 0 ? ready : models) {
          try {
            return await attempt(model, params);
          } catch (error) {
            if (params.abortSignal?.aborted) throw error;
            const seconds = APICallError.isInstance(error) ? Number(error.responseHeaders?.["retry-after"]) || 0 : 0;
            skippedUntil.set(model, now() + Math.max(skipMs, seconds * 1000));
            console.error(`Genie: ${model.modelId} failed: ${error instanceof Error ? error.message : "unknown error"}`);
            last = error;
          }
        }
        throw last;
      },
    },
  });
}
