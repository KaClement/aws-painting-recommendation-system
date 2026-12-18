import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import PaintingTile from "../components/PaintingTile";
import SiteNav from "../components/SiteNav";
import { getArtist, getArtistPaintings, splitLabels } from "../services/artists";
import type { ArtistDetails, Painting } from "../types";
import NotFoundPage from "./NotFoundPage";
import styles from "./ArtistPage.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; artist: ArtistDetails; paintings: Painting[] };

type SortId = "earliest" | "newest" | "name";

const SORTS: { id: SortId; label: string }[] = [
  { id: "earliest", label: "Year, earliest first" },
  { id: "newest", label: "Year, newest first" },
  { id: "name", label: "Name" },
];

const decadeOf = (year: number) => Math.floor(year / 10) * 10;

function sortPaintings(paintings: Painting[], sort: SortId): Painting[] {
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

export default function ArtistPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    Promise.all([getArtist(id), getArtistPaintings(id)])
      .then(([artist, paintings]) => {
        if (cancelled) return;
        setState(artist ? { status: "ready", artist, paintings } : { status: "missing" });
      })
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    document.title = state.status === "ready" ? `${state.artist.fullName} · Videre` : "Videre";
  }, [state]);

  if (state.status === "missing") return <NotFoundPage heading="This artist isn’t here." />;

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
        {state.status === "ready" && <Artist artist={state.artist} paintings={state.paintings} />}
      </div>
    </div>
  );
}

function Artist({ artist, paintings }: { artist: ArtistDetails; paintings: Painting[] }) {
  return (
    <main className={styles.layout}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <span className={styles.context}>Paintings by</span> {artist.fullName}
        </h1>
      </header>
      <AboutArtist artist={artist} />
      <Works artist={artist} paintings={paintings} />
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

/* ---------- Sidebar: who they were ---------- */

function AboutArtist({ artist }: { artist: ArtistDetails }) {
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 2500);
    return () => window.clearTimeout(t);
  }, [notice]);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      // Rejects when the share sheet is closed without sharing, which needs no message.
      await navigator.share({ title: `Paintings by ${artist.fullName}`, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Link copied");
    } catch {
      setNotice("Couldn’t copy the link");
    }
  }

  const facts: [string, string | number | undefined][] = [
    ["Born", artist.birth],
    ["Died", artist.death],
    ["Nationality", artist.nationality],
    [artist.movements.length > 1 ? "Movements" : "Movement", artist.movements.join(", ") || undefined],
  ];

  return (
    <aside className={styles.aside} aria-labelledby="about-artist-heading">
      <h2 id="about-artist-heading" className={styles.asideHeading}>
        About the artist
      </h2>
      <dl className={styles.facts}>
        {facts
          .filter(([, value]) => value !== undefined)
          .map(([label, value]) => (
            <div key={label} className={styles.fact}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className={styles.more}>
        More details at{" "}
        <a href={`https://www.wikidata.org/wiki/${artist.id}`} className={styles.moreLink}>
          Wikidata
        </a>
      </p>
      <button type="button" className={styles.share} onClick={share}>
        {notice || "Share"}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {notice}
      </span>
    </aside>
  );
}

/* ---------- Their paintings: sort, filters and grid ---------- */

function Works({ artist, paintings }: { artist: ArtistDetails; paintings: Painting[] }) {
  const [params, setParams] = useSearchParams();

  const styleOptions = [...new Set(paintings.flatMap((p) => splitLabels(p.style)))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
  const decadeOptions = [
    ...new Set(paintings.flatMap((p) => (p.year === undefined ? [] : [decadeOf(p.year)]))),
  ].sort((a, b) => a - b);

  // A value the URL names but no painting has is ignored, so the selects always show what applies.
  const sort = SORTS.find((s) => s.id === params.get("sort"))?.id ?? "earliest";
  const style = styleOptions.find((s) => s === params.get("style")) ?? "";
  const decadeParam = Number(params.get("decade"));
  const decade = decadeOptions.includes(decadeParam) ? decadeParam : undefined;

  const shown = sortPaintings(paintings, sort).filter(
    (p) =>
      (!style || splitLabels(p.style).includes(style)) &&
      (decade === undefined || (p.year !== undefined && decadeOf(p.year) === decade)),
  );
  const filtered = Boolean(style) || decade !== undefined;

  function choose(key: "sort" | "style" | "decade", value: string, fallback = "") {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  function clearFilters() {
    const next = new URLSearchParams(params);
    next.delete("style");
    next.delete("decade");
    setParams(next, { replace: true });
  }

  const total = paintings.length;
  const count = filtered
    ? `${shown.length} of ${total} ${total === 1 ? "painting" : "paintings"}`
    : `${total} ${total === 1 ? "painting" : "paintings"}`;

  return (
    <section className={styles.works} aria-labelledby="works-heading">
      <h2 id="works-heading" className="visually-hidden">
        Paintings
      </h2>
      {total > 0 && (
        <div className={styles.controls}>
          <p className={styles.count}>{count}</p>
          <span className={styles.spacer} />
          {styleOptions.length > 1 && (
            <label className={styles.control}>
              <span className={styles.controlLabel}>Style</span>
              <select value={style} onChange={(e) => choose("style", e.target.value)}>
                <option value="">Any style</option>
                {styleOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}
          {decadeOptions.length > 1 && (
            <label className={styles.control}>
              <span className={styles.controlLabel}>Decade</span>
              <select value={decade ?? ""} onChange={(e) => choose("decade", e.target.value)}>
                <option value="">Any decade</option>
                {decadeOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}s
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={styles.control}>
            <span className={styles.controlLabel}>Sort by</span>
            <select value={sort} onChange={(e) => choose("sort", e.target.value, "earliest")}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {total === 0 && <p className={styles.note}>The catalogue has no paintings by {artist.fullName} yet.</p>}
      {total > 0 && shown.length === 0 && (
        <p className={styles.note}>
          No paintings match these filters.{" "}
          <button type="button" className={styles.textButton} onClick={clearFilters}>
            Clear filters
          </button>
        </p>
      )}
      {shown.length > 0 && (
        <ul className={styles.grid}>
          {shown.map((p) => (
            <li key={p.id}>
              <PaintingTile painting={p} caption={p.year ?? "Year unknown"} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
