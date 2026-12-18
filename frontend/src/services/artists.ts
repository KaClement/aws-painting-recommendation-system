// An artist and their paintings, for the artist's page.
import type { ArtistDetails, Painting } from "../types";
import { apiGet } from "./api";
import { toPainting, type ApiArtist, type ApiPainting } from "./paintings";

interface ApiArtistDetails extends ApiArtist {
  style: string | null;
}

/** The catalogue keeps movements and styles as Wikidata labels joined with ", ". */
export function splitLabels(joined: string | null | undefined): string[] {
  return (joined ?? "")
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
}

/** Undefined when there is no such artist. */
export async function getArtist(id: string): Promise<ArtistDetails | undefined> {
  const a = await apiGet<ApiArtistDetails>(`/artists/${encodeURIComponent(id)}`);
  if (!a) return undefined;
  return {
    id: a.artistId,
    fullName: a.fullName ?? "Unknown artist",
    nationality: a.nationality ?? undefined,
    birth: a.birth ?? undefined,
    death: a.death ?? undefined,
    movements: splitLabels(a.style),
  };
}

// The API's largest page.
const PAGE = 100;

/** Every painting by the artist, in the API's order (by name). */
export async function getArtistPaintings(id: string): Promise<Painting[]> {
  const all: Painting[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const rows = await apiGet<ApiPainting[]>(`/artists/${encodeURIComponent(id)}/paintings`, { limit: PAGE, offset });
    all.push(...(rows ?? []).map(toPainting));
    if (!rows || rows.length < PAGE) return all;
  }
}
