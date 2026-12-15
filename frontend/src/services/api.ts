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

/** GET /api/<path>. Resolves to undefined on 404, throws on any other failure. */
export async function apiGet<T>(path: string, params: Record<string, string | number | undefined> = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") query.set(k, String(v));
  const qs = query.size ? `?${query}` : "";
  const res = await fetch(`/api${path}${qs}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`GET /api${path} failed: ${res.status}`);
  return camelize((await res.json()) as T);
}
