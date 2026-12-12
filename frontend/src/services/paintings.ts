// Data access for pages. Everything is mocked for now; each function is async
// so swapping the body for a fetch() to the FastAPI backend changes no caller.
import type { CatalogueStats, Painting, Review } from "../types";
import { catalogueStats, paintings, reviewsByPainting } from "./mockData";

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
