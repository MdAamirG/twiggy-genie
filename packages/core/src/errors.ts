import { z } from "zod";

/** Public contract: add codes, never rename or remove one (D33). */
export type ErrorCode = "VALIDATION_ERROR" | "UNAUTHORIZED" | "INTERNAL_ERROR" | "RESTAURANT_NOT_FOUND";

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

/** Turns anything thrown into an AppError. Unexpected errors are logged, and their text is not exposed. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  console.error(error);
  return new AppError("INTERNAL_ERROR", "Something went wrong on our side. Please try again.");
}

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError("VALIDATION_ERROR", z.prettifyError(result.error));
}
