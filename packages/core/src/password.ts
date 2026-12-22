import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

// OWASP's recommended minimum for argon2id. Written into each hash, so that it can be raised later.
const COST = { memory: 19456, passes: 2, parallelism: 1 };
const PREFIX = `$argon2id$v=19$m=${COST.memory},t=${COST.passes},p=${COST.parallelism}$`;

const derive = async (password: string, salt: Buffer) =>
  (await promisify(argon2)("argon2id", { message: password, nonce: salt, tagLength: 32, ...COST })) as Buffer;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${PREFIX}${salt.toString("base64url")}$${(await derive(password, salt)).toString("base64url")}`;
}

/** Takes as long without a hash as with one, so that timing doesn't reveal which emails have an account. */
export async function passwordMatches(password: string, hash: string | null | undefined) {
  const [salt, key] = (hash ?? `${PREFIX}${"A".repeat(22)}$${"A".repeat(43)}`).slice(PREFIX.length).split("$") as [string, string];
  const matches = timingSafeEqual(await derive(password, Buffer.from(salt, "base64url")), Buffer.from(key, "base64url"));
  return matches && Boolean(hash);
}
