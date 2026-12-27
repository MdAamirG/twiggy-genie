import type { auditLog, Db } from "@twiggy/db";
import type { User } from "./tokens.ts";

/** Who is asking, when, and under which settings. Every tool gets one. */
export type Context = {
  db: Db;
  user: User;
  now: Date;
  /** Also require the current time to be inside `open_hours` (D8). Off by default. */
  enforceOpenHours: boolean;
  /** How long a confirmation from `preview_order` can be used. */
  confirmTtlSeconds: number;
  /** How many delivery minutes pass in a real one (D44), except that cooking takes at least 90 real seconds (D124). */
  simSpeed: number;
  /** Where the call came from, for the audit log. */
  source: typeof auditLog.$inferSelect.source;
};
