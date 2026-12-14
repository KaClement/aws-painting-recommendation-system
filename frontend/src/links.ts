// Paths for the catalogue's browse pages. The pages themselves don't exist yet,
// so these currently land on the 404 page.
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const artistPath = (id: string) => `/artists/${id}`;
export const stylePath = (style: string) => `/styles/${slug(style)}`;
export const subjectPath = (subject: string) => `/subjects/${slug(subject)}`;
export const museumPath = (id: string) => `/museums/${id}`;

export const memberPath = (handle: string) => `/members/${encodeURIComponent(handle)}`;

/** Main sections in the site header. None of these pages exist yet. */
export const siteSections = [
  { label: "Paintings", path: "/paintings" },
  { label: "Artists", path: "/artists" },
  { label: "Museums", path: "/museums" },
  { label: "Lists", path: "/lists" },
] as const;
