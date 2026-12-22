import { type Db, eq, users } from "@twiggy/db";
import { z } from "zod";
import { AppError, atMost, parse } from "./errors.ts";
import { hashPassword, passwordMatches } from "./password.ts";
import { newUser, profileColumns, profileInput, profileOf } from "./profile.ts";
import { endSession, issueToken } from "./tokens.ts";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const email = z.string().trim().toLowerCase().max(254);
const password = z.string().max(200, atMost(200));

export const signUpInput = profileInput.required({ name: true, city: true }).extend({
  email: email.pipe(z.email("Enter an email address, such as name@example.com")),
  password: password.min(8, "Use at least 8 characters"),
});

export const logInInput = z.object({ email, password });

export async function signUp(db: Db, now: Date, input: unknown) {
  const { email, password, ...profile } = parse(signUpInput, input);
  const columns = profileColumns(profile);
  const [user] = await db
    .insert(users)
    .values({ ...newUser(columns, now), email, password_hash: await hashPassword(password) })
    .onConflictDoNothing({ target: users.email })
    .returning();
  if (!user) throw new AppError("EMAIL_TAKEN", "There is already an account with this email. Log in instead.");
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
  return { session: token, maxAge: SESSION_SECONDS, profile: profileOf(user) };
}

export const logOut = endSession;
