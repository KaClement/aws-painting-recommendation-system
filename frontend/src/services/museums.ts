// A museum and its paintings, for the page a painting's museum tag opens.
import type { Museum, Painting } from "../types";
import { apiGet } from "./api";
import { toPainting, type ApiPainting } from "./paintings";

interface ApiMuseum {
  museumId: string;
  name: string | null;
  city: string | null;
  country: string | null;
  address: string | null;
}

const toMuseum = (m: ApiMuseum): Museum => ({
  id: m.museumId,
  name: m.name ?? "Museum",
  city: m.city ?? undefined,
  country: m.country ?? undefined,
  address: m.address ?? undefined,
});

// The API's largest page.
const PAGE = 100;

async function allPages<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    // apiGet already camelized the rows into T; its generic describes the raw API shape.
    const rows = (await apiGet<unknown[]>(path, { limit: PAGE, offset })) as T[] | undefined;
    all.push(...(rows ?? []));
    if (!rows || rows.length < PAGE) return all;
  }
}

/** Undefined when there is no such museum. */
export async function getMuseum(id: string): Promise<Museum | undefined> {
  const m = await apiGet<ApiMuseum>(`/museums/${encodeURIComponent(id)}`);
  return m && toMuseum(m);
}

export async function getMuseumPaintings(id: string): Promise<Painting[]> {
  return (await allPages<ApiPainting>(`/museums/${encodeURIComponent(id)}/paintings`)).map(toPainting);
}
