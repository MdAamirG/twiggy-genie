import { ChevronRight } from "lucide-react";

/** What a reply took. The API sends it when the reply ends, and doesn't keep it. */
export type Turn = { models: string[]; steps: number; input_tokens: number; output_tokens: number; ms: number };

/** Google's list prices in dollars for a million tokens, read and written. The same as in evals/src/report.ts. */
const PRICES: Record<string, [read: number, written: number]> = {
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.1-flash-lite": [0.25, 1.5],
};

/** One reply can take two models, and the tokens aren't split between them, so this takes the mean. */
function costOf({ models, input_tokens, output_tokens }: Turn) {
  const prices = models.flatMap((model) => (PRICES[model] ? [PRICES[model]] : []));
  if (prices.length === 0 || prices.length < models.length) return undefined;
  const mean = (which: 0 | 1) => prices.reduce((sum, price) => sum + price[which], 0) / prices.length;
  return (input_tokens * mean(0) + output_tokens * mean(1)) / 1e6;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The technical side of a reply, for those who want to know. */
export function Trace({ turn, calls }: { turn: Turn; calls: number }) {
  if (turn.steps === 0) return null; // written by code, without a model
  const models = [...new Set(turn.models)].join(", ");
  const cost = costOf(turn);
  const facts = [
    ["Model", models],
    ["Model steps", turn.steps],
    ["Tool calls", calls],
    ["Time", seconds(turn.ms)],
    ["Tokens read", turn.input_tokens.toLocaleString("en-IN")],
    ["Tokens written", turn.output_tokens.toLocaleString("en-IN")],
    ...(cost === undefined ? [] : [["Cost at list price", `$${cost.toFixed(5)}`]]),
  ] as const;
  return (
    <details className="group/trace type-caption w-fit text-muted-foreground">
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-sm tabular-nums transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-3 transition-transform group-open/trace:rotate-90" />
        {models} · {calls} {calls === 1 ? "tool call" : "tool calls"} · {seconds(turn.ms)}
      </summary>
      <dl className="mt-1 grid animate-rise grid-cols-2 gap-x-6 gap-y-3 rounded-md border bg-card p-4 sm:grid-cols-4">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="font-semibold break-words text-foreground tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
