export type Profile = {
  name: string | null;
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

/** Calls our API with the login cookie. Any failure is an ApiError whose message can be shown. */
export async function callApi<T = undefined>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: body && JSON.stringify(body),
  }).catch(() => undefined);
  const data: unknown = await res?.json().catch(() => undefined); // logging out answers with nothing
  if (res?.ok) return data as T;
  const error = (data as ErrorBody | undefined)?.error;
  if (!error) throw new ApiError("Couldn't reach Twiggy. Please try again in a moment.");
  throw new ApiError(error.message, error.code, error.details?.fields);
}

export const logIn = (login: { email: string; password: string }) => callApi<Profile>("POST", "/api/auth/login", login);
