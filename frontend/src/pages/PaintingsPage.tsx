import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PaintingTile from "../components/PaintingTile";
import SiteNav from "../components/SiteNav";
import { listPaintings } from "../services/paintings";
import type { Painting } from "../types";
import styles from "./PaintingsPage.module.css";

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; paintings: Painting[] };

export default function PaintingsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    listPaintings({ q, style: params.get("style") ?? undefined, subject: params.get("subject") ?? undefined, limit: 100 })
      .then((paintings) => !cancelled && setState({ status: "ready", paintings }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [params, q]);

  useEffect(() => {
    document.title = "Paintings · Videre";
  }, []);

  function search(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams(params);
    if (draft.trim()) next.set("q", draft.trim());
    else next.delete("q");
    setParams(next);
  }

  return (
    <div className={styles.page}>
      <div className="container">
        <SiteNav className={styles.nav} />
        <main>
          <h1 className={styles.title}>Paintings</h1>
          <form className={styles.search} onSubmit={search} role="search">
            <label className="visually-hidden" htmlFor="painting-search">
              Search by painting or artist
            </label>
            <input
              id="painting-search"
              className={styles.input}
              type="search"
              placeholder="Search by painting or artist"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className={styles.button}>
              Search
            </button>
          </form>

          {/* The ad slots start level with the first painting, and stay there while it loads. */}
          <div data-ad-anchor>
            {state.status === "loading" && <p className={styles.note} aria-busy="true">Loading…</p>}
            {state.status === "error" && <p className={styles.note}>The catalogue couldn’t be reached. Try again in a moment.</p>}
            {state.status === "ready" && state.paintings.length === 0 && <p className={styles.note}>No paintings match.</p>}
            {state.status === "ready" && state.paintings.length > 0 && (
              <div className={styles.grid}>
                {state.paintings.map((p) => (
                  <PaintingTile key={p.id} painting={p} />
                ))}
              </div>
            )}
          </div>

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
      </div>
    </div>
  );
}
