import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import PaintingTile from "../components/PaintingTile";
import SiteNav from "../components/SiteNav";
import { PAINTING_SORTS as SORTS, sortPaintings } from "../paintingSort";
import { getMuseum, getMuseumPaintings } from "../services/museums";
import type { Museum, Painting } from "../types";
import NotFoundPage from "./NotFoundPage";
import styles from "./ArtistPage.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; museum: Museum; paintings: Painting[] };

/** Where a painting's museum tag leads: that museum's paintings and nothing else. */
export default function MuseumPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    Promise.all([getMuseum(id), getMuseumPaintings(id)])
      .then(([museum, paintings]) => {
        if (cancelled) return;
        setState(museum ? { status: "ready", museum, paintings } : { status: "missing" });
      })
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    document.title = state.status === "ready" ? `${state.museum.name} · Videre` : "Videre";
  }, [state]);

  if (state.status === "missing") return <NotFoundPage heading="This museum isn’t here." />;

  return (
    <div className={styles.page}>
      <div className="container">
        <SiteNav className={styles.nav} />
        {state.status === "loading" && (
          <p className={styles.note} aria-busy="true">
            Loading…
          </p>
        )}
        {state.status === "error" && <p className={styles.note}>The catalogue couldn’t be reached. Try again in a moment.</p>}
        {state.status === "ready" && <MuseumPaintings museum={state.museum} paintings={state.paintings} />}
      </div>
    </div>
  );
}

function MuseumPaintings({ museum, paintings }: { museum: Museum; paintings: Painting[] }) {
  const [params, setParams] = useSearchParams();
  const sort = SORTS.find((s) => s.id === params.get("sort"))?.id ?? "earliest";
  const shown = sortPaintings(paintings, sort);

  function choose(value: string) {
    const next = new URLSearchParams(params);
    if (value !== "earliest") next.set("sort", value);
    else next.delete("sort");
    setParams(next, { replace: true });
  }

  const total = paintings.length;
  return (
    <main style={{ marginTop: 24 }}>
      <h1 className={styles.title}>
        <span className={styles.context}>Paintings at</span> {museum.name}
      </h1>
      <section style={{ marginTop: 24 }} aria-labelledby="works-heading" data-ad-anchor>
        <h2 id="works-heading" className="visually-hidden">
          Paintings
        </h2>
        {total > 0 && (
          <div className={styles.controls}>
            <p className={styles.count}>
              {total} {total === 1 ? "painting" : "paintings"}
            </p>
            <span className={styles.spacer} />
            <label className={styles.control}>
              <span className={styles.controlLabel}>Sort by</span>
              <select value={sort} onChange={(e) => choose(e.target.value)}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {total === 0 && <p className={styles.note}>The catalogue has no paintings at {museum.name} yet.</p>}
        {total > 0 && (
          <ul className={styles.grid}>
            {shown.map((p) => (
              <li key={p.id}>
                <PaintingTile painting={p} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className={styles.credits}>
        Details from{" "}
        <a href="https://www.wikidata.org" className={styles.link}>
          Wikidata
        </a>{" "}
        (CC0). Images from{" "}
        <a href="https://commons.wikimedia.org" className={styles.link}>
          Wikimedia Commons
        </a>
        ; author and licence are on each painting’s page.
      </p>
    </main>
  );
}
