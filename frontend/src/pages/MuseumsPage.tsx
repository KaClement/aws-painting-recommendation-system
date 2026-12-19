import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SiteNav from "../components/SiteNav";
import { museumPath } from "../links";
import { getMuseumMap, getMuseums, type MapMuseum } from "../services/museums";
import type { MuseumDetails } from "../types";
import artist from "./ArtistPage.module.css";
import styles from "./MuseumsPage.module.css";

// Leaflet loads only when a museum page shows a map.
const MuseumMap = lazy(() => import("../components/MuseumMap"));

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; museums: MuseumDetails[]; pins: MapMuseum[] };

type SortId = "paintings" | "name";

const SORTS: { id: SortId; label: string }[] = [
  { id: "paintings", label: "Most paintings" },
  { id: "name", label: "Name" },
];

const byName = (a: MuseumDetails, b: MuseumDetails) => a.name.localeCompare(b.name);

function sortMuseums(museums: MuseumDetails[], sort: SortId): MuseumDetails[] {
  // Museums with equally many paintings keep name order.
  return [...museums].sort(sort === "name" ? byName : (a, b) => b.paintingCount - a.paintingCount || byName(a, b));
}

/** The museums with coordinates, cut down to one painter's paintings. */
function byPainter(pins: MapMuseum[], artistId: string | null): MapMuseum[] {
  if (!artistId) return pins;
  return pins
    .map((m) => {
      const paintings = m.paintings.filter((p) => p.artistId === artistId);
      return { ...m, paintings, paintingCount: paintings.length };
    })
    .filter((m) => m.paintingCount > 0);
}

/** Painters with two or more paintings on the map, by name. */
function painters(pins: MapMuseum[]): { id: string; name: string; count: number }[] {
  const found = new Map<string, { id: string; name: string; count: number }>();
  for (const m of pins) {
    for (const p of m.paintings) {
      if (!p.artistId) continue;
      const entry = found.get(p.artistId) ?? { id: p.artistId, name: p.artistName ?? p.artistId, count: 0 };
      entry.count += 1;
      found.set(p.artistId, entry);
    }
  }
  return [...found.values()].filter((a) => a.count >= 2).sort((a, b) => a.name.localeCompare(b.name));
}

/** The museums index: every museum in the catalogue, in the artist page's layout. */
export default function MuseumsPage() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [params, setParams] = useSearchParams();
  const [hoverId, setHoverId] = useState<string>();
  // ?museum=<QID> (the museum page's link) opens that museum's card on first view.
  const [selectedId, setSelectedId] = useState(() => params.get("museum") ?? undefined);
  const artistParam = params.get("artist");
  const sort = SORTS.find((s) => s.id === params.get("sort"))?.id ?? "paintings";

  useEffect(() => {
    let cancelled = false;
    // The list still works when the map's data can't be read.
    Promise.all([getMuseums(), getMuseumMap().catch(() => [])])
      .then(([museums, pins]) => !cancelled && setState({ status: "ready", museums, pins }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.title = "Museums · Videre";
  }, []);

  const pins = state.status === "ready" ? state.pins : undefined;
  const artists = useMemo(() => painters(pins ?? []), [pins]);
  const artistId = artists.some((a) => a.id === artistParam) ? artistParam : null;
  const shownPins = useMemo(() => byPainter(pins ?? [], artistId), [pins, artistId]);

  function choose(value: string) {
    const next = new URLSearchParams(params);
    if (value !== "paintings") next.set("sort", value);
    else next.delete("sort");
    setParams(next, { replace: true });
  }

  function choosePainter(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set("artist", value);
    else next.delete("artist");
    setSelectedId(undefined);
    setParams(next, { replace: true });
  }


  return (
    <div className={artist.page}>
      <div className="container">
        <SiteNav className={artist.nav} />
        <main style={{ marginTop: 24 }}>
          <h1 className={artist.title}>Museums</h1>
          {state.status === "loading" && (
            <p className={artist.note} aria-busy="true">
              Loading…
            </p>
          )}
          {state.status === "error" && <p className={artist.note}>The catalogue couldn’t be reached. Try again in a moment.</p>}
          {state.status === "ready" && (() => {
            // With a painter picked, the list keeps the museums on the map that hold their paintings.
            const counts = new Map(shownPins.map((m) => [m.id, m.paintingCount]));
            const museums = (artistId ? state.museums.filter((m) => counts.has(m.id)) : state.museums).map((m) =>
              artistId ? { ...m, paintingCount: counts.get(m.id)! } : m,
            );
            return (
            <section style={{ marginTop: 24 }} data-ad-anchor aria-labelledby="museums-heading">
              <h2 id="museums-heading" className="visually-hidden">
                All museums
              </h2>
              <div className={artist.controls}>
                <p className={artist.count}>
                  {museums.length} {museums.length === 1 ? "museum" : "museums"}
                </p>
                <span className={artist.spacer} />
                {artists.length > 0 && (
                  <label className={artist.control}>
                    <span className={artist.controlLabel}>Paintings by</span>
                    <select value={artistId ?? ""} onChange={(e) => choosePainter(e.target.value)}>
                      <option value="">All painters</option>
                      {artists.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className={artist.control}>
                  <span className={artist.controlLabel}>Sort by</span>
                  <select value={sort} onChange={(e) => choose(e.target.value)}>
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {shownPins.length > 0 && (
                <Suspense fallback={<div className={styles.map} aria-busy="true" />}>
                  <MuseumMap
                    className={styles.map}
                    label="Map of museums"
                    museums={shownPins}
                    hoverId={hoverId}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </Suspense>
              )}
              {museums.length === 0 && <p className={artist.note}>{artistId ? "No museum holds a painting by this painter." : "The catalogue has no museums yet."}</p>}
              <ul className={styles.list}>
                {sortMuseums(museums, sort).map((m) => (
                  <li
                    key={m.id}
                    className={`${styles.row} ${m.id === selectedId ? styles.selected : ""}`}
                    onMouseEnter={() => setHoverId(m.id)}
                    onMouseLeave={() => setHoverId(undefined)}
                    onFocus={() => setHoverId(m.id)}
                    onBlur={() => setHoverId(undefined)}
                  >
                    <Link to={museumPath(m.id)} className={styles.name}>
                      {m.name}
                    </Link>
                    <span className={styles.place}>{[m.city, m.country].filter(Boolean).join(", ") || "Location unknown"}</span>
                    <span className={styles.paintings}>
                      {m.paintingCount} {m.paintingCount === 1 ? "painting" : "paintings"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            );
          })()}
        </main>
      </div>
    </div>
  );
}
