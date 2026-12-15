// Data access for pages. The catalogue comes from the backend (/api); ratings,
// reviews and lists are still mocked, each function async so swapping a body
// for a fetch() changes no caller.
import type { CatalogueStats, Painting, PaintingList, RatingSummary, Review } from "../types";
import { apiGet } from "./api";
import {
  myLists,
  popularReviewsByPainting,
  publicLists,
  reviewsByPainting,
} from "./mockData";

/** The Third of May 1808: where the landing page's "explore" links go. */
export const FEATURED_PAINTING_ID = "Q1091086";

// Shapes of the API's responses after camelize(); see backend/views/schemas.py.
interface ApiArtist {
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
  address: string | null;
}
interface ApiPainting {
  paintingId: string;
  name: string | null;
  artistId: string | null;
  style: string | null;
  subject: string | null;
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

function toPainting(p: ApiPainting): Painting {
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
    museum: p.museum
      ? { id: p.museum.museumId, name: p.museum.name ?? "Museum", city: p.museum.city ?? undefined, address: p.museum.address ?? undefined }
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
  const rows = await listPaintings({ artistId, limit: limit + 1 });
  return rows.filter((p) => p.id !== paintingId).slice(0, limit);
}

export async function getFriendReviews(paintingId: string): Promise<Review[]> {
  return reviewsByPainting[paintingId] ?? [];
}

export async function getPopularReviews(paintingId: string): Promise<Review[]> {
  return popularReviewsByPainting[paintingId] ?? [];
}

/** Mock: a stable, made-up rating spread per painting, peaking near 4 stars. */
export async function getRatingSummary(paintingId: string): Promise<RatingSummary> {
  let seed = [...paintingId].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const peak = 6 + Math.floor(rand() * 3); // bucket 6–8 = 3.5–4.5 stars
  const histogram = Array.from({ length: 10 }, (_, i) =>
    Math.round(200 * Math.exp(-((i - peak) ** 2) / 6) * (0.7 + rand() * 0.6)),
  );
  const ratings = histogram.reduce((a, b) => a + b, 0);
  return {
    histogram,
    seenCount: Math.round(ratings * (1.6 + rand())),
    listCount: publicLists.filter((l) => l.paintingIds.includes(paintingId)).length,
  };
}

/** Public lists by other members that include this painting. */
export async function getListsWithPainting(paintingId: string): Promise<PaintingList[]> {
  return publicLists.filter((l) => l.paintingIds.includes(paintingId));
}

/** The viewer's own lists. Copies, so the page can change them locally. */
export async function getMyLists(): Promise<PaintingList[]> {
  return myLists.map((l) => ({ ...l, paintingIds: [...l.paintingIds] }));
}
