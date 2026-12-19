// Shapes the UI works with. services/api.ts maps the API's snake_case JSON
// (backend/views/schemas.py) onto these.

export interface Artist {
  id: string;
  fullName: string;
  nationality?: string;
  birth?: number;
  death?: number;
}

/** What an artist's page shows about them. */
export interface ArtistDetails extends Artist {
  /** Wikidata's movements for the artist, e.g. ["Romanticism", "Rococo"]. */
  movements: string[];
}

export interface Museum {
  id: string;
  name: string;
  city?: string;
  country?: string;
  address?: string;
}

/** What a museum's page and the museums index show. */
export interface MuseumDetails extends Museum {
  paintingCount: number;
  /** Undefined when Wikidata has no coordinates for the museum or its parent. */
  lat?: number;
  lon?: number;
}

export interface Painting {
  id: string;
  name: string;
  artist: Artist;
  /** Empty when Wikidata has no movement for it. */
  style: string;
  subject?: string;
  year?: number;
  museum?: Museum;
  /** One condensed paragraph: origin, how it was painted, a fun fact. */
  description?: string;
  /** Whether the museum currently shows it. Unknown when undefined. */
  onDisplay?: boolean;
  imageUrl?: string;
  /** Wikimedia Commons file URL: the image's source and credit link. */
  commonsUrl?: string;
  /** Placeholder colour shown while there is no image. */
  tint: string;
}

export interface Friend {
  handle: string;
  avatarColor: string;
}

export interface Member {
  id: string;
  name: string;
  /** Where the member's profile lives; null until the server gave them one. */
  handle: string | null;
  avatarUrl: string | null;
}

export interface Review {
  id: string;
  /** Who wrote it: a friend, another member, or the viewer. */
  friend: Friend;
  /** 0–5 in half steps. */
  rating: number;
  /** The author's profile handle, when they have one. */
  authorHandle?: string;
  /** Undefined when the author didn't say. */
  seenInPerson?: boolean;
  text: string;
}

export interface RatingSummary {
  /** Number of ratings at 0.5, 1, 1.5 … 5 stars (10 buckets). */
  histogram: number[];
  seenCount: number;
  listCount: number;
}

export type SeenHow = "in-person" | "online";

/** A list made by a member: a playlist of paintings. */
export interface PaintingList {
  id: string;
  name: string;
  owner: Friend;
  paintingIds: string[];
}

export interface CatalogueStats {
  paintings: number;
  artists: number;
  museums: number;
}

export type OAuthProvider = "google" | "github";
