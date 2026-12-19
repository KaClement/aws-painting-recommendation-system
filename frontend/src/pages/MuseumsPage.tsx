import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SiteNav from "../components/SiteNav";
import { museumPath } from "../links";
import { getMuseums } from "../services/museums";
import type { MuseumDetails } from "../types";
import artist from "./ArtistPage.module.css";
import styles from "./MuseumsPage.module.css";

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; museums: MuseumDetails[] };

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

/** The museums index: every museum in the catalogue, in the artist page's layout. */
export default function MuseumsPage() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [params, setParams] = useSearchParams();
  const sort = SORTS.find((s) => s.id === params.get("sort"))?.id ?? "paintings";

  useEffect(() => {
    let cancelled = false;
    getMuseums()
      .then((museums) => !cancelled && setState({ status: "ready", museums }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.title = "Museums · Videre";
  }, []);

  function choose(value: string) {
    const next = new URLSearchParams(params);
    if (value !== "paintings") next.set("sort", value);
    else next.delete("sort");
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
          {state.status === "ready" && (
            <section style={{ marginTop: 24 }} data-ad-anchor aria-labelledby="museums-heading">
              <h2 id="museums-heading" className="visually-hidden">
                All museums
              </h2>
              <div className={artist.controls}>
                <p className={artist.count}>
                  {state.museums.length} {state.museums.length === 1 ? "museum" : "museums"}
                </p>
                <span className={artist.spacer} />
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
              {state.museums.length === 0 && <p className={artist.note}>The catalogue has no museums yet.</p>}
              <ul className={styles.list}>
                {sortMuseums(state.museums, sort).map((m) => (
                  <li key={m.id} className={styles.row}>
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
          )}
        </main>
      </div>
    </div>
  );
}
