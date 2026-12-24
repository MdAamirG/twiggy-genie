import { type Db, eq, users } from "@twiggy/db";
import { z } from "zod";
import { resetIdleDemo } from "./demo.ts";
import { AppError, atMost, invalid, parse } from "./errors.ts";
import { hashPassword, passwordMatches } from "./password.ts";
import { newUser, profileColumns, profileInput, profileOf } from "./profile.ts";
import { endSession, issueToken } from "./tokens.ts";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const email = z.string().trim().toLowerCase().max(254);
const password = z.string().max(200, atMost(200));

/** Turns what `read` refuses into a mistake of that field, so that it is reported beside the others. */
const readBy =
  <T>(read: (value: T) => unknown, path: string[] = []) =>
  (value: T, ctx: z.core.$RefinementCtx<T>) => {
    try {
      read(value);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      ctx.addIssue({ code: "custom", message: error.message, path, params: { error } });
    }
  };

const signUpFields = profileInput.required({ name: true, city: true }).extend({
  email: email.pipe(z.email("Enter an email address, such as name@example.com")),
  password: password.min(8, "Use at least 8 characters"),
  city: z.string().superRefine(readBy((city) => profileColumns({ city }))),
  diet: z.string().superRefine(readBy((diet) => profileColumns({ diet }))).optional(),
  allergens: z.array(z.string()).superRefine(readBy((allergens) => profileColumns({ allergens }))).optional(),
});
const pinFields = signUpFields.pick({ city: true, lat: true, lng: true }).strip();

/** The pin is checked even if other fields are wrong, but not without the city it should be in. */
export const signUpInput = signUpFields.superRefine(
  readBy(({ city, lat, lng }) => profileColumns({ city, lat, lng }), ["lat"]),
  { when: ({ value }) => pinFields.safeParse(value).success },
);

export const logInInput = z.object({ email, password });

const emailTaken = () => new AppError("EMAIL_TAKEN", "There is already an account with this email. Log in instead.");

/** Finds every mistake before refusing, so that none shows up only on a second try. A single one keeps its own code (D63). */
async function parseSignUp(db: Db, input: unknown) {
  const { data, error } = signUpInput.safeParse(input);
  const issues = [...(error?.issues ?? [])];
  const given = z.object({ email: signUpFields.shape.email }).safeParse(input);
  if (given.success && (await db.select({ id: users.id }).from(users).where(eq(users.email, given.data.email))).length > 0) {
    const taken = emailTaken();
    issues.push({ code: "custom", message: taken.message, path: ["email"], params: { error: taken }, input: undefined });
  }
  const [first] = issues;
  if (data && !first) return data;
  const own: unknown = first?.code === "custom" && first.params?.error;
  throw issues.length === 1 && own instanceof AppError ? own : invalid(new z.ZodError(issues));
}

export async function signUp(db: Db, now: Date, input: unknown) {
  const { email, password, ...profile } = await parseSignUp(db, input);
  const columns = profileColumns(profile);
  const [user] = await db
    .insert(users)
    .values({ ...newUser(columns, now), email, password_hash: await hashPassword(password) })
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (!user) throw emailTaken(); // by another sign-up at the same moment
  return profileOf(user);
}

/** Starts a session. The answer is the same for a wrong password and an unknown email. */
export async function logIn(db: Db, now: Date, input: unknown) {
  const { email, password } = parse(logInInput, input);
  const [user] = email.includes("\0") ? [] : await db.select().from(users).where(eq(users.email, email));
  if (!(await passwordMatches(password, user?.password_hash)) || !user) {
    throw new AppError("INVALID_CREDENTIALS", "Wrong email or password.");
  }
  const expires_at = new Date(now.getTime() + SESSION_SECONDS * 1000);
  const { token } = await issueToken(db, now, user.id, { kind: "session", expires_at });
  return { session: token, maxAge: SESSION_SECONDS, profile: profileOf(await resetIdleDemo(db, now, user)) };
}

export const logOut = endSession;
