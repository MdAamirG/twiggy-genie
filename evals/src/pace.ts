import { setTimeout as sleep } from "node:timers/promises";
import type { Spent } from "./play.ts";

const MINUTE = 60_000;

/**
 * Keeps a run under the model's limits for a minute by waiting between turns. A wait inside a turn would count as latency, and towards
 * the turn's own time limit (D114). A turn begins once the last minute held at most `requests` and `tokens`, which leaves room for it.
 */
export function pacer({ requests, tokens, retries, restMs = MINUTE }: { requests: number; tokens: number; retries: number; restMs?: number }, clock = { now: () => performance.now(), sleep: (ms: number): Promise<unknown> => sleep(ms) }) {
  let recent: { at: number; requests: number; tokens: number }[] = [];
  return {
    /** How often the user presses Retry in one turn. */
    retries,
    async wait() {
      for (;;) {
        recent = recent.filter(({ at }) => at > clock.now() - MINUTE);
        const used = recent.reduce((sum, turn) => ({ requests: sum.requests + turn.requests, tokens: sum.tokens + turn.tokens }), { requests: 0, tokens: 0 });
        if (used.requests <= requests && used.tokens <= tokens) return;
        await clock.sleep(recent[0]!.at + MINUTE - clock.now() + 1);
      }
    },
    /** After a turn that no model answered. */
    rest: () => clock.sleep(restMs),
    used: ({ steps, input_tokens, output_tokens }: Pick<Spent, "steps" | "input_tokens" | "output_tokens">) => {
      recent.push({ at: clock.now(), requests: steps, tokens: input_tokens + output_tokens });
    },
  };
}
export type Pace = ReturnType<typeof pacer>;
