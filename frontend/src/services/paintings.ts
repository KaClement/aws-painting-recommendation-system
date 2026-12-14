// Data access for pages. Everything is mocked for now; each function is async
// so swapping the body for a fetch() to the FastAPI backend changes no caller.
import type { CatalogueStats, Painting, PaintingList, RatingSummary, Review } from "../types";
import {
  catalogueStats,
  myLists,
  paintings,
  popularReviewsByPainting,
  publicLists,
  reviewsByPainting,
} from "./mockData";

export const FEATURED_PAINTING_ID = "2608";

export async function getPainting(id: string): Promise<Painting | undefined> {
  return paintings.find((p) => p.id === id);
}

export async function getFriendReviews(paintingId: string): Promise<Review[]> {
  return reviewsByPainting[paintingId] ?? [];
}

export async function getLandingCollage(): Promise<Painting[]> {
  return paintings.slice(0, 6);
}

export async function getCatalogueStats(): Promise<CatalogueStats> {
  return catalogueStats;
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

/** Mock: same style first, then same subject. The recommender will replace this. */
export async function getSimilarPaintings(paintingId: string, limit = 6): Promise<Painting[]> {
  const self = paintings.find((p) => p.id === paintingId);
  if (!self) return [];
  const score = (p: Painting) =>
    (p.style === self.style ? 2 : 0) + (self.subject && p.subject === self.subject ? 1 : 0);
  return paintings
    .filter((p) => p.id !== paintingId && p.artist.id !== self.artist.id && score(p) > 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}

export async function getMoreByArtist(paintingId: string, limit = 6): Promise<Painting[]> {
  const self = paintings.find((p) => p.id === paintingId);
  if (!self) return [];
  return paintings.filter((p) => p.id !== paintingId && p.artist.id === self.artist.id).slice(0, limit);
}

/** Public lists by other members that include this painting. */
export async function getListsWithPainting(paintingId: string): Promise<PaintingList[]> {
  return publicLists.filter((l) => l.paintingIds.includes(paintingId));
}

/** The viewer's own lists. Copies, so the page can change them locally. */
export async function getMyLists(): Promise<PaintingList[]> {
  return myLists.map((l) => ({ ...l, paintingIds: [...l.paintingIds] }));
}

export function getPaintingById(id: string): Painting | undefined {
  return paintings.find((p) => p.id === id);
}
