// Shapes the UI works with. When the backend is wired in, map the API's
// PaintingOut (backend/views/schemas.py) onto these in services/.

export interface Artist {
  id: string;
  fullName: string;
  nationality: string;
  birth: number;
  death: number;
}

export interface Museum {
  id: string;
  name: string;
  city: string;
  country: string;
}

export interface Painting {
  id: string;
  name: string;
  artist: Artist;
  style: string;
  subject?: string;
  museum?: Museum;
  imageUrl?: string;
  /** Placeholder colour shown while there is no image. */
  tint: string;
}

export interface Friend {
  handle: string;
  avatarColor: string;
}

export interface Review {
  id: string;
  friend: Friend;
  /** 0–5 in half steps. */
  rating: number;
  seenInPerson: boolean;
  text: string;
}

export interface CatalogueStats {
  paintings: number;
  artists: number;
  museums: number;
}

export type OAuthProvider = "google" | "github";
