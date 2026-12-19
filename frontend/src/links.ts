// Paths for the catalogue's pages. /paintings, an artist's page and the museum pages exist so far;
// the others currently land on the 404 page.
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

/** Main sections in the site header. Artists and Lists have no page yet. */
export const siteSections = [
  { label: "Paintings", path: "/paintings" },
  { label: "Artists", path: "/artists" },
  { label: "Museums", path: "/museums" },
  { label: "Lists", path: "/lists" },
] as const;
