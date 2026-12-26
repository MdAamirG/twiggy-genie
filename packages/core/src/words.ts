import { inLatin } from "./devanagari.ts";

export const singular = (word: string) => word.replace(/ies$/, "y").replace(/(?<!s)s$/, "");

/**
 * Returns the keys whose word list contains `text`, ignoring case, hyphens, underscores and a plural "s".
 * Only whole entries match: "non-veg" must never be read as "veg", nor "nutmeg" as "nut".
 */
export function keysFor<K extends string>(words: Record<K, string[]>, text: string): K[] {
  const word = inLatin(text).toLowerCase().replace(/[\s_-]+/g, " ").trim();
  return (Object.keys(words) as K[]).filter((key) => words[key].includes(word) || words[key].includes(singular(word)));
}
