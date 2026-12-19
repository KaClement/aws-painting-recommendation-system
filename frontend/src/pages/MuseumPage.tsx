import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import PaintingTile from "../components/PaintingTile";
import SiteNav from "../components/SiteNav";
import { PAINTING_SORTS as SORTS, sortPaintings } from "../paintingSort";
import { useAuth } from "../services/auth";
import { getMuseum, getMuseumPaintings, getSeenInPerson } from "../services/museums";
import type { MuseumDetails, Painting } from "../types";
import NotFoundPage from "./NotFoundPage";
import styles from "./ArtistPage.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; museum: MuseumDetails; paintings: Painting[] };

/** A museum's page, in the artist page's layout: details in the sidebar, paintings in the grid. */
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
        {state.status === "ready" && <Museum museum={state.museum} paintings={state.paintings} />}
      </div>
    </div>
  );
}

function Museum({ museum, paintings }: { museum: MuseumDetails; paintings: Painting[] }) {
  return (
    <main className={styles.layout}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <span className={styles.context}>Paintings at</span> {museum.name}
        </h1>
        <SeenHere museum={museum} />
      </header>
      <AboutMuseum museum={museum} />
      <Works museum={museum} paintings={paintings} />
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

/** Signed in: how many of this museum's paintings the member marked seen in person. */
function SeenHere({ museum }: { museum: MuseumDetails }) {
  const { member } = useAuth();
  const [seen, setSeen] = useState<number>();
  const memberId = member?.id;

  useEffect(() => {
    setSeen(undefined);
    if (!memberId) return;
    let cancelled = false;
    getSeenInPerson(museum.id).then((n) => !cancelled && setSeen(n));
    return () => {
      cancelled = true;
    };
  }, [museum.id, memberId]);

  if (!memberId || seen === undefined) return null;
  return (
    <p className={styles.count} style={{ marginTop: 12 }}>
      You’ve seen {seen} of {museum.paintingCount} here in person.
    </p>
  );
}

/* ---------- Sidebar: where it is ---------- */

function AboutMuseum({ museum }: { museum: MuseumDetails }) {
  const facts: [string, string | undefined][] = [
    ["Address", museum.address],
    ["City", museum.city],
    ["Country", museum.country],
  ];
  // A plain search link: no embedded map and no API key.
  const where = [museum.address ?? museum.name, museum.city, museum.country].filter(Boolean).join(", ");
  return (
    <aside className={styles.aside} aria-labelledby="about-museum-heading">
      <h2 id="about-museum-heading" className={styles.asideHeading}>
        About the museum
      </h2>
      <dl className={styles.facts}>
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className={styles.fact}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className={styles.more}>
        <a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(where)}`} className={styles.moreLink}>
          Open in OpenStreetMap
        </a>
      </p>
      <p className={styles.more}>
        More details at{" "}
        <a href={`https://www.wikidata.org/wiki/${museum.id}`} className={styles.moreLink}>
          Wikidata
        </a>
      </p>
    </aside>
  );
}

/* ---------- Its paintings: sort and grid ---------- */

function Works({ museum, paintings }: { museum: MuseumDetails; paintings: Painting[] }) {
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
    <section className={styles.works} aria-labelledby="works-heading" data-ad-anchor>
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
  );
}
