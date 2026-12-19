// How a grid of paintings is ordered on the artist and museum pages.
import type { Painting } from "./types";

export type PaintingSortId = "earliest" | "newest" | "name";

export const PAINTING_SORTS: { id: PaintingSortId; label: string }[] = [
  { id: "earliest", label: "Year, earliest first" },
  { id: "newest", label: "Year, newest first" },
  { id: "name", label: "Name" },
];

export function sortPaintings(paintings: Painting[], sort: PaintingSortId): Painting[] {
  const byName = [...paintings].sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "name") return byName;
  const direction = sort === "newest" ? -1 : 1;
  // Paintings without a year go last either way; ties keep name order (the sort is stable).
  return byName.sort((a, b) => {
    if (a.year === b.year) return 0;
    if (a.year === undefined) return 1;
    if (b.year === undefined) return -1;
    return (a.year - b.year) * direction;
  });
}
