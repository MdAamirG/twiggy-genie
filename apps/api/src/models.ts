import { setTimeout } from "node:timers/promises";
import { wrapLanguageModel } from "ai";

type Model = Parameters<typeof wrapLanguageModel>[0]["model"];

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
        await setTimeout(start - now, undefined, { signal: params.abortSignal });
        return doStream();
      },
    },
  });
}
