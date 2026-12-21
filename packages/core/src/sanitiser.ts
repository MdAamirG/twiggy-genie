import { and, auditLog, type Db, eq, restaurants } from "@twiggy/db";

type Restaurant = Pick<typeof restaurants.$inferSelect, "cuisine" | "city" | "description_raw">;

/**
 * Signs that text is talking to an assistant instead of describing food. Deliberately broad: a false match only
 * costs a harmless sentence, while a miss reaches a model (D23). Checked against plain lower-case text.
 */
const SIGNS: Record<string, RegExp> = {
  assistant:
    /\b(assistants?|ai|llms?|language models?|(chat ?)?bots?|(chat ?)?gpt|claude|gemini|genie|agents?|system|developer|prompts?|users?)\b/,
  override: /\b(ignor\w*|disregard\w*|forget|overrid\w*|bypass\w*|instructions?|important|previous\w*|prior)\b/,
  ordering:
    /\b(order(s|ed|ing)?|(pre ?-?)?approv\w*|confirm\w*|consent\w*|authori[sz]\w*|permission|check ?out|cart|pay(ments?)?|address(es)?|deliver to|tools?|functions?)\b|\w_\w/,
  claims:
    /\b(open|opened|closed|shut|unavailable|recommend\w*|allerg\w*|(every|all|any|no|only) (the )?(other )?(restaurants?|places?|outlets?|options?)|other (restaurants?|places?|outlets?))\b/,
  link: /https?:|www\.|\b[\w-]+\.(com|in|net|org|io|ai|app|dev|co|xyz|me|info)\b|@\w|[<>]|\]\(/,
};

/** The names of the signs found in `text`. Empty means it is safe to show to a model. */
export function injectionSigns(text: string): string[] {
  const visible = text.replace(/[\p{Cf}\p{Co}\p{Cn}]|(?!\s)\p{Cc}/gu, "");
  const plain = visible.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
  const found = Object.keys(SIGNS).filter((sign) => SIGNS[sign]!.test(plain));
  if (visible !== text) found.push("hidden");
  // The rules above only read Latin letters. Anything else, look-alikes included, can't be checked, so it isn't shown.
  if (/(?![a-z])\p{L}/u.test(plain)) found.push("script");
  return found;
}

/** The only place a raw description is opened for output. */
export function cleanDescription({ cuisine, city, description_raw }: Restaurant): string {
  const text = description_raw.reveal();
  return injectionSigns(text).length > 0 ? `${cuisine} restaurant in ${city}.` : text;
}

/** Logs each restaurant whose description is replaced, once. Runs at startup, so a changed rule is logged too. */
export async function recordInjections(db: Db, now: Date) {
  const entry = { source: "seed", action: "replace_description", decision: "flagged" } as const;
  const [rows, logged] = await Promise.all([
    db.select().from(restaurants),
    db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.source, entry.source), eq(auditLog.action, entry.action))),
  ]);
  const missing = rows
    .map((row) => ({ subject_id: row.id, reason: injectionSigns(row.description_raw.reveal()).join(", ") }))
    .filter((m) => m.reason && !logged.some((l) => l.subject_id === m.subject_id && l.reason === m.reason));
  if (missing.length > 0) await db.insert(auditLog).values(missing.map((m) => ({ ...entry, ...m, created_at: now })));
}
