// Member profiles: the public reads at /members/<handle> and the signed-in member's own edits.
import type { Painting, SeenHow } from "../types";
import { apiGet, apiSend, apiUpload } from "./api";
import { toPainting, type ApiPainting } from "./paintings";

// Shapes of the API's answers after camelize(); see backend/views/schemas.py.
interface ApiProfile {
  handle: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  createdAt: string;
  isOwner: boolean;
  favourites: ApiPainting[];
  bannerPaintingId: string | null;
  counts: ProfileCounts;
  histogram: number[];
  inPerson: number;
  online: number;
}
interface ApiShelfItem {
  painting: ApiPainting;
  rating: number | null;
  seenHow: SeenHow | null;
  seenOn: string | null;
  liked: boolean;
  viewCount: number | null;
  lastSeenAt: string | null;
}
interface ApiProfileReview {
  id: number;
  painting: ApiPainting;
  text: string;
  rating: number | null;
  seenHow: SeenHow | null;
  createdAt: string;
}
interface ApiProfileList {
  id: number;
  name: string;
  paintingCount: number;
  paintings: ApiPainting[];
}
interface ApiActivity {
  id: number;
  kind: ActivityKind;
  painting: ApiPainting;
  rating: number | null;
  listName: string | null;
  createdAt: string;
}
/** PATCH /me and the picture routes answer with the member, as GET /me does. */
export interface ApiMe {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  handle: string | null;
  uploadedPicture: boolean;
}

export interface ProfileCounts {
  seen: number;
  liked: number;
  rated: number;
  reviews: number;
  lists: number;
  /** Only in the owner's own view. */
  watchlist: number | null;
  viewed: number | null;
}

export interface Profile {
  handle: string;
  name: string;
  avatarUrl: string | null;
  bio: string;
  location: string;
  website: string;
  memberSince: Date;
  isOwner: boolean;
  favourites: Painting[];
  bannerPaintingId: string | null;
  counts: ProfileCounts;
  /** Ratings at 0.5, 1 ... 5 stars. */
  histogram: number[];
  inPerson: number;
  online: number;
}

export type ShelfKind = "seen" | "liked" | "rated" | "watchlist" | "viewed";

export interface ShelfItem {
  painting: Painting;
  rating: number;
  seenHow: SeenHow | null;
  seenOn: string | null;
  viewCount: number;
  lastSeenAt: Date | null;
}

export interface ProfileReview {
  id: string;
  painting: Painting;
  text: string;
  rating: number;
  seenHow: SeenHow | null;
  createdAt: Date;
}

export interface ProfileList {
  id: string;
  name: string;
  paintingCount: number;
  paintings: Painting[];
}

export type ActivityKind = "like" | "seen" | "rate" | "review" | "list_add" | "watchlist";

export interface Activity {
  id: string;
  kind: ActivityKind;
  painting: Painting;
  rating: number;
  listName: string | null;
  createdAt: Date;
}

const handleIn = (handle: string) => `/members/${encodeURIComponent(handle)}`;

/** Undefined when nobody has this handle. */
export async function getProfile(handle: string): Promise<Profile | undefined> {
  const p = await apiGet<ApiProfile>(handleIn(handle));
  if (!p) return undefined;
  return {
    handle: p.handle,
    name: p.displayName ?? p.handle,
    avatarUrl: p.avatarUrl,
    bio: p.bio ?? "",
    location: p.location ?? "",
    website: p.website ?? "",
    memberSince: new Date(p.createdAt),
    isOwner: p.isOwner,
    favourites: p.favourites.map(toPainting),
    bannerPaintingId: p.bannerPaintingId,
    counts: p.counts,
    histogram: p.histogram,
    inPerson: p.inPerson,
    online: p.online,
  };
}

export async function getShelf(handle: string, kind: ShelfKind): Promise<ShelfItem[]> {
  const rows = (await apiGet<ApiShelfItem[]>(`${handleIn(handle)}/shelves/${kind}`)) ?? [];
  return rows.map((r) => ({
    painting: toPainting(r.painting),
    rating: r.rating ?? 0,
    seenHow: r.seenHow,
    seenOn: r.seenOn,
    viewCount: r.viewCount ?? 0,
    lastSeenAt: r.lastSeenAt ? new Date(r.lastSeenAt) : null,
  }));
}

export async function getProfileReviews(handle: string): Promise<ProfileReview[]> {
  const rows = (await apiGet<ApiProfileReview[]>(`${handleIn(handle)}/reviews`)) ?? [];
  return rows.map((r) => ({
    id: String(r.id),
    painting: toPainting(r.painting),
    text: r.text,
    rating: r.rating ?? 0,
    seenHow: r.seenHow,
    createdAt: new Date(r.createdAt),
  }));
}

export async function getProfileLists(handle: string): Promise<ProfileList[]> {
  const rows = (await apiGet<ApiProfileList[]>(`${handleIn(handle)}/lists`)) ?? [];
  return rows.map((l) => ({
    id: String(l.id),
    name: l.name,
    paintingCount: l.paintingCount,
    paintings: l.paintings.map(toPainting),
  }));
}

export async function getActivity(handle: string): Promise<Activity[]> {
  const rows = (await apiGet<ApiActivity[]>(`${handleIn(handle)}/activity`)) ?? [];
  return rows.map((a) => ({
    id: String(a.id),
    kind: a.kind,
    painting: toPainting(a.painting),
    rating: a.rating ?? 0,
    listName: a.listName,
    createdAt: new Date(a.createdAt),
  }));
}

/** What the edit form sends; blank text clears a field. */
export interface ProfileEdit {
  displayName: string;
  handle: string;
  bio: string;
  location: string;
  website: string;
}

/** Saves the form's fields. Rejects with an ApiError: 409 for a taken handle, 422 for a refused value. */
export async function saveProfile(edit: ProfileEdit): Promise<ApiMe> {
  return (await apiSend<ApiMe>("PATCH", "/me", edit))!;
}

export async function saveFavourites(paintingIds: string[]): Promise<void> {
  await apiSend("PUT", "/me/favourites", { paintingIds });
}

export async function saveBanner(paintingId: string | null): Promise<ApiMe> {
  return (await apiSend<ApiMe>("PATCH", "/me", { bannerPaintingId: paintingId }))!;
}

export const uploadPicture = (file: File) => apiUpload<ApiMe>("/me/picture", file);

export async function removePicture(): Promise<ApiMe> {
  return (await apiSend<ApiMe>("DELETE", "/me/picture"))!;
}
