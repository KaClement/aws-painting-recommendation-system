// Museums and their paintings, for the museum pages.
import type { MuseumDetails, Painting } from "../types";
import { apiGet } from "./api";
import { toPainting, type ApiPainting } from "./paintings";

interface ApiMuseumWithCount {
  museumId: string;
  name: string | null;
  city: string | null;
  country: string | null;
  address: string | null;
  paintingCount: number;
  lat: number | null;
  lon: number | null;
}

const toMuseum = (m: ApiMuseumWithCount): MuseumDetails => ({
  id: m.museumId,
  name: m.name ?? "Museum",
  city: m.city ?? undefined,
  country: m.country ?? undefined,
  address: m.address ?? undefined,
  paintingCount: m.paintingCount,
  lat: m.lat ?? undefined,
  lon: m.lon ?? undefined,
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

/** Every museum in the catalogue, in the API's order (by name). */
export async function getMuseums(): Promise<MuseumDetails[]> {
  return (await allPages<ApiMuseumWithCount>("/museums")).map(toMuseum);
}

/** Undefined when there is no such museum. */
export async function getMuseum(id: string): Promise<MuseumDetails | undefined> {
  const m = await apiGet<ApiMuseumWithCount>(`/museums/${encodeURIComponent(id)}`);
  return m && toMuseum(m);
}

export async function getMuseumPaintings(id: string): Promise<Painting[]> {
  return (await allPages<ApiPainting>(`/museums/${encodeURIComponent(id)}/paintings`)).map(toPainting);
}

/** How many of the museum's paintings the signed-in member saw in person. Undefined
 *  when signed out or when the count can't be read; the page then just omits the line. */
export async function getSeenInPerson(id: string): Promise<number | undefined> {
  try {
    const r = await apiGet<{ seenInPerson: number }>(`/me/museums/${encodeURIComponent(id)}/seen`);
    return r?.seenInPerson;
  } catch {
    return undefined;
  }
}

/** A museum with coordinates, as one map pin shows it. */
export interface MapMuseum {
  id: string;
  name: string;
  city?: string;
  country?: string;
  lat: number;
  lon: number;
  paintingCount: number;
  paintings: MapPainting[];
}

export interface MapPainting {
  id: string;
  name: string;
  artistId?: string;
  artistName?: string;
  year?: number;
  imageUrl?: string;
}

interface ApiMapMuseum {
  museumId: string;
  name: string | null;
  city: string | null;
  country: string | null;
  lat: number;
  lon: number;
  paintingCount: number;
  paintings: {
    paintingId: string;
    name: string | null;
    artistId: string | null;
    artistName: string | null;
    year: number | null;
    imageUrl: string | null;
  }[];
}

/** Every museum with coordinates, its painting count and its paintings, in one call. */
export async function getMuseumMap(): Promise<MapMuseum[]> {
  const rows = (await apiGet<ApiMapMuseum[]>("/museums/map")) ?? [];
  return rows.map((m) => ({
    id: m.museumId,
    name: m.name ?? "Museum",
    city: m.city ?? undefined,
    country: m.country ?? undefined,
    lat: m.lat,
    lon: m.lon,
    paintingCount: m.paintingCount,
    paintings: m.paintings.map((p) => ({
      id: p.paintingId,
      name: p.name ?? "Untitled",
      artistId: p.artistId ?? undefined,
      artistName: p.artistName ?? undefined,
      year: p.year ?? undefined,
      imageUrl: p.imageUrl ?? undefined,
    })),
  }));
}
