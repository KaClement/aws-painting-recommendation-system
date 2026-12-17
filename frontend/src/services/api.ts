// The one place that talks to the backend. The API speaks snake_case; the UI
// speaks camelCase, so every response goes through camelize().

type Camelize<S extends string> = S extends `${infer A}_${infer B}` ? `${A}${Capitalize<Camelize<B>>}` : S;
export type Camel<T> = T extends readonly (infer U)[]
  ? Camel<U>[]
  : T extends object
    ? { [K in keyof T as K extends string ? Camelize<K> : K]: Camel<T[K]> }
    : T;

const camelKey = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

export function camelize<T>(value: T): Camel<T> {
  if (Array.isArray(value)) return value.map(camelize) as Camel<T>;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [camelKey(k), camelize(v)]),
    ) as Camel<T>;
  }
  return value as Camel<T>;
}

/** A failed call; `status` tells a taken handle (409) from a refused value (422). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The API's own explanation, when it gave a plain one ("That handle is taken"). */
    readonly detail?: string,
  ) {
    super(message);
  }
}

async function failure(res: Response, what: string): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  return new ApiError(res.status, `${what} failed: ${res.status}`, typeof body?.detail === "string" ? body.detail : undefined);
}

/** GET /api/<path>. Resolves to undefined on 404, throws on any other failure. */
export async function apiGet<T>(path: string, params: Record<string, string | number | undefined> = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") query.set(k, String(v));
  const qs = query.size ? `?${query}` : "";
  const res = await fetch(`/api${path}${qs}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw await failure(res, `GET /api${path}`);
  return camelize((await res.json()) as T);
}

const snakeKey = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function snakeize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(snakeize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [snakeKey(k), snakeize(v)]));
  }
  return value;
}

/** POST/PUT/DELETE /api/<path> with a camelCase body sent as snake_case. Resolves to
 *  undefined when the answer has no body (204); throws on any failure, 409 included. */
export async function apiSend<T = undefined>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(snakeize(body)) : undefined,
  });
  if (!res.ok) throw await failure(res, `${method} /api${path}`);
  if (res.status === 204) return undefined;
  return camelize((await res.json()) as T);
}

/** POST /api/<path> with one file as multipart form data. */
export async function apiUpload<T>(path: string, file: File) {
  const form = new FormData();
  form.set("file", file);
  const res = await fetch(`/api${path}`, { method: "POST", body: form });
  if (!res.ok) throw await failure(res, `POST /api${path}`);
  return camelize((await res.json()) as T);
}
