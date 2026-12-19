// Paths for the catalogue's pages. /paintings, an artist's page and a museum's paintings exist so far;
// the others currently land on the 404 page. A museum is a tag on a painting, so it has no section
// in the header and no index page.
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
  { label: "Lists", path: "/lists" },
] as const;
