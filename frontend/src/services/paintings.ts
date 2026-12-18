// Catalogue data from the backend (/api). Member data (ratings, reviews, lists) is in member.ts.
import type { CatalogueStats, Painting } from "../types";
import { apiGet } from "./api";

// Shapes of the API's responses after camelize(); see backend/views/schemas.py.
export interface ApiArtist {
  artistId: string;
  fullName: string | null;
  nationality: string | null;
  birth: number | null;
  death: number | null;
}
interface ApiMuseum {
  museumId: string;
  name: string | null;
  city: string | null;
  country: string | null;
  address: string | null;
}
export interface ApiPainting {
  paintingId: string;
  name: string | null;
  artistId: string | null;
  style: string | null;
  subject: string | null;
  year: number | null;
  link: string | null;
  imageUrl: string | null;
  artist: ApiArtist | null;
  museum: ApiMuseum | null;
}

const TINT = "#2b2f36";

/** Commons' Special:FilePath URL -> the file's page, where its author and licence are. */
function commonsFilePage(link: string | null): string | undefined {
  const m = link?.match(/Special:FilePath\/(.+)$/);
  return m ? `https://commons.wikimedia.org/wiki/File:${m[1]}` : undefined;
}

export function toPainting(p: ApiPainting): Painting {
  return {
    id: p.paintingId,
    name: p.name ?? "Untitled",
    artist: {
      id: p.artist?.artistId ?? p.artistId ?? "",
      fullName: p.artist?.fullName ?? "Unknown artist",
      nationality: p.artist?.nationality ?? undefined,
      birth: p.artist?.birth ?? undefined,
      death: p.artist?.death ?? undefined,
    },
    style: p.style ?? "",
    subject: p.subject ?? undefined,
    year: p.year ?? undefined,
    museum: p.museum
      ? { id: p.museum.museumId, name: p.museum.name ?? "Museum", city: p.museum.city ?? undefined, country: p.museum.country ?? undefined, address: p.museum.address ?? undefined }
      : undefined,
    imageUrl: p.imageUrl ?? undefined,
    commonsUrl: commonsFilePage(p.link),
    tint: TINT,
  };
}

export interface PaintingFilters {
  q?: string;
  style?: string;
  subject?: string;
  artistId?: string;
  museumId?: string;
  limit?: number;
}

export async function listPaintings(f: PaintingFilters = {}): Promise<Painting[]> {
  const rows = await apiGet<ApiPainting[]>("/paintings", {
    q: f.q,
    style: f.style,
    subject: f.subject,
    artist_id: f.artistId,
    museum_id: f.museumId,
    limit: f.limit,
  });
  return (rows ?? []).map(toPainting);
}

export async function getPainting(id: string): Promise<Painting | undefined> {
  const row = await apiGet<ApiPainting>(`/paintings/${encodeURIComponent(id)}`);
  return row && toPainting(row);
}

export async function getLandingCollage(): Promise<Painting[]> {
  return listPaintings({ limit: 6 });
}

export async function getCatalogueStats(): Promise<CatalogueStats> {
  const stats = await apiGet<CatalogueStats>("/stats");
  return stats ?? { paintings: 0, artists: 0, museums: 0 };
}

export async function getSimilarPaintings(paintingId: string, limit = 6): Promise<Painting[]> {
  const rows = await apiGet<ApiPainting[]>(`/paintings/${encodeURIComponent(paintingId)}/similar`, { limit });
  return (rows ?? []).map(toPainting);
}

export async function getMoreByArtist(paintingId: string, artistId: string, limit = 6): Promise<Painting[]> {
  // A painting with no known artist has an empty id, which apiGet drops: the
  // request would then list the whole catalogue as this artist's work.
  if (!artistId) return [];
  const rows = await listPaintings({ artistId, limit: limit + 1 });
  return rows.filter((p) => p.id !== paintingId).slice(0, limit);
}
