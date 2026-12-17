// The member's side of the API: state per painting, reviews, ratings and lists.
// Everything under /me, and writing, needs a signed-in member: the backend answers 401 otherwise.
import type { Friend, PaintingList, RatingSummary, Review, SeenHow } from "../types";
import { apiGet, apiSend } from "./api";

const AVATAR_COLORS = ["#6b5b8a", "#3f6e73", "#7a5a3c", "#4d5f86", "#5e7350", "#8a6d3b"];

/** A stable colour per handle; the API has no avatars yet. */
export function friendOf(handle: string | null): Friend {
  const name = handle ?? "member";
  const hash = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  return { handle: name, avatarColor: AVATAR_COLORS[hash % AVATAR_COLORS.length] };
}

// Shapes of the API's answers after camelize(); see backend/views/schemas.py.
interface ApiState {
  rating: number | null;
  seen: boolean;
  seenHow: SeenHow | null;
  seenOn: string | null;
  watchlist: boolean;
  liked: boolean;
}
interface ApiReview {
  id: number;
  author: string | null;
  authorHandle: string | null;
  text: string;
  rating: number | null;
  seenHow: SeenHow | null;
  mine: boolean;
}
interface ApiRatings {
  histogram: number[];
  seenCount: number;
  listCount: number;
}
interface ApiList {
  id: number;
  name: string;
  owner: string | null;
  paintingIds: string[];
}

/** The viewer's own reactions to one painting. */
export interface Reactions {
  seen: boolean;
  seenHow: SeenHow | null;
  /** yyyy-mm-dd, or "" when not given. */
  seenOn: string;
  watchlist: boolean;
  /** 0 when not rated. */
  rating: number;
  liked: boolean;
}

export const emptyReactions: Reactions = { seen: false, seenHow: null, seenOn: "", watchlist: false, rating: 0, liked: false };

const toReactions = (s: ApiState): Reactions => ({
  seen: s.seen,
  seenHow: s.seenHow,
  seenOn: s.seenOn ?? "",
  watchlist: s.watchlist,
  rating: s.rating ?? 0,
  liked: s.liked,
});

const toList = (l: ApiList): PaintingList => ({
  id: String(l.id),
  name: l.name,
  owner: friendOf(l.owner),
  paintingIds: l.paintingIds,
});

const id = encodeURIComponent;

export async function getMyReactions(paintingId: string): Promise<Reactions> {
  const state = await apiGet<ApiState>(`/me/paintings/${id(paintingId)}`);
  return state ? toReactions(state) : emptyReactions;
}

/** Sends only the fields in `patch`; resolves to the state the server saved. */
export async function saveMyReactions(paintingId: string, patch: Partial<Reactions>): Promise<Reactions> {
  const { rating, seenOn, ...rest } = patch;
  const body = {
    ...rest,
    ...(rating !== undefined && { rating: rating || null }),
    ...(seenOn !== undefined && seenOn !== "" && { seenOn }),
  };
  return toReactions((await apiSend<ApiState>("PUT", `/me/paintings/${id(paintingId)}`, body))!);
}

export interface ReviewsOfPainting {
  mine: Review | null;
  others: Review[];
}

export async function getReviews(paintingId: string): Promise<ReviewsOfPainting> {
  const rows = (await apiGet<ApiReview[]>(`/paintings/${id(paintingId)}/reviews`)) ?? [];
  const toReview = (r: ApiReview): Review => ({
    id: String(r.id),
    friend: friendOf(r.author),
    authorHandle: r.authorHandle ?? undefined,
    rating: r.rating ?? 0,
    seenInPerson: r.seenHow ? r.seenHow === "in-person" : undefined,
    text: r.text,
  });
  return { mine: rows.filter((r) => r.mine).map(toReview)[0] ?? null, others: rows.filter((r) => !r.mine).map(toReview) };
}

export async function postReview(paintingId: string, text: string): Promise<void> {
  await apiSend("POST", `/paintings/${id(paintingId)}/reviews`, { text });
}

export async function deleteReview(reviewId: string): Promise<void> {
  await apiSend("DELETE", `/reviews/${id(reviewId)}`);
}

export async function getRatingSummary(paintingId: string): Promise<RatingSummary> {
  const r = await apiGet<ApiRatings>(`/paintings/${id(paintingId)}/ratings`);
  return r ?? { histogram: Array(10).fill(0), seenCount: 0, listCount: 0 };
}

/** Lists by any member that include this painting. */
export async function getListsWithPainting(paintingId: string): Promise<PaintingList[]> {
  return ((await apiGet<ApiList[]>(`/paintings/${id(paintingId)}/lists`)) ?? []).map(toList);
}

export async function getMyLists(): Promise<PaintingList[]> {
  return ((await apiGet<ApiList[]>("/me/lists")) ?? []).map(toList);
}

export async function createList(name: string): Promise<PaintingList> {
  return toList((await apiSend<ApiList>("POST", "/me/lists", { name }))!);
}

export async function addToList(listId: string, paintingId: string): Promise<PaintingList> {
  return toList((await apiSend<ApiList>("PUT", `/me/lists/${id(listId)}/paintings/${id(paintingId)}`))!);
}

export async function removeFromList(listId: string, paintingId: string): Promise<PaintingList> {
  return toList((await apiSend<ApiList>("DELETE", `/me/lists/${id(listId)}/paintings/${id(paintingId)}`))!);
}

/** One page open: the backend counts it for the member's Viewed shelf. Best effort. */
export async function recordView(paintingId: string): Promise<void> {
  await apiSend("POST", `/me/paintings/${id(paintingId)}/views`);
}
