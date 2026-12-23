export type Profile = {
  name: string | null;
  email: string | null;
  city: string;
  address: string | null;
  diet: string;
  allergens: string[];
  budget: number | null;
};

export class ApiError extends Error {
  readonly code: string | undefined;
  readonly fields: Record<string, string[]> | undefined;

  constructor(message: string, code?: string, fields?: Record<string, string[]>) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

type ErrorBody = { error?: { code: string; message: string; details?: { fields?: Record<string, string[]> } } };

/** Why a call failed. Nothing to read means that the API couldn't be reached. */
export async function errorFrom(res: Response | undefined) {
  const { error } = ((await res?.json().catch(() => undefined)) ?? {}) as ErrorBody;
  if (!error) return new ApiError("Couldn't reach Twiggy. Please try again in a moment.");
  return new ApiError(error.message, error.code, error.details?.fields);
}

/** Calls our API with the login cookie. Any failure is an ApiError whose message can be shown. */
export async function callApi<T = undefined>(method: "GET" | "POST" | "PUT", path: string, body?: object): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: body && JSON.stringify(body),
  }).catch(() => undefined);
  if (!res?.ok) throw await errorFrom(res);
  return (await res.json().catch(() => undefined)) as T; // logging out answers with nothing
}

/** Where this browser keeps the id of its latest chat. By browser, not by account, because visitors share the demo accounts (D88). */
export const CHAT_KEY = "genie-chat";
/** The allergies of that chat that the visitor chose not to save. */
export const NOT_NOW_KEY = "genie-not-now";
export function forgetChat() {
  localStorage.removeItem(CHAT_KEY);
  localStorage.removeItem(NOT_NOW_KEY);
}

export const logIn = (login: { email: string; password: string }) => callApi<Profile>("POST", "/api/auth/login", login);
