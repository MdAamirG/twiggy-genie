import { z } from "zod";

/** Public contract: add codes, never rename or remove one (D33). */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "INTERNAL_ERROR"
  | "RATE_LIMITED"
  | "RESTAURANT_NOT_FOUND"
  | "UNKNOWN_ALLERGEN"
  | "DISH_NOT_FOUND"
  | "DIET_BLOCKED"
  | "ALLERGEN_BLOCKED"
  | "RESTAURANT_CLOSED"
  | "DIFFERENT_RESTAURANT"
  | "INVALID_QUANTITY"
  | "CART_BLOCKED"
  | "CART_EMPTY"
  | "ADDRESS_REQUIRED"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "CART_CHANGED"
  | "ACKNOWLEDGEMENT_REQUIRED"
  | "ORDER_NOT_FOUND"
  | "CANNOT_CANCEL"
  | "EMAIL_TAKEN"
  | "INVALID_CREDENTIALS"
  | "TOKEN_NOT_FOUND"
  | "CHAT_NOT_FOUND"
  | "CHAT_BUSY"
  | "NOT_IN_CART"
  | "GROUP_NOT_FOUND"
  | "GROUP_CLOSED"
  | "GROUP_FULL"
  | "NOT_JOINED"
  | "NOT_THE_HOST";

/** A failure the caller should see. `message` is written for a model or a user to read. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return { error: { code: this.code, message: this.message, details: this.details } };
  }
}

/**
 * Turns anything thrown into an AppError. Unexpected errors are logged, and their text is not exposed. A failed query is
 * logged by its cause, because its own message holds the values, such as a password hash.
 */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  console.error(error instanceof Error && error.cause ? error.cause : error);
  return new AppError("INTERNAL_ERROR", "Something went wrong on our side. Please try again.");
}

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw invalid(result.error);
}

/** The fields let a form show each mistake where it was made. */
export const invalid = (error: z.ZodError) =>
  new AppError("VALIDATION_ERROR", z.prettifyError(error), { fields: z.flattenError(error).fieldErrors });

export const atMost = (max: number) => `Use at most ${max} characters`;

/** Postgres takes no NUL character, not even to compare an id with. */
const withoutNul = (text: z.ZodString) => text.refine((value) => !value.includes("\0"), "Can't contain a NUL character");

/** Text a person typed. */
export const typedText = (max: number) => withoutNul(z.string().trim().min(1, "Can't be empty").max(max, atMost(max)));

/** An id from the caller, to look up. */
export const idText = () => withoutNul(z.string());

/** For words that aren't in one of our word lists. Lists what is accepted, so the caller can fix it. */
export function unknownValue(field: string, value: string | string[], words: object, code: ErrorCode = "VALIDATION_ERROR") {
  const accepted = Object.keys(words);
  return new AppError(
    code,
    `Unknown ${field} ${[value].flat().map((word) => JSON.stringify(word)).join(", ")}. Use one of: ${accepted.join(", ")}. Common words for these work too.`,
    { accepted },
  );
}
