import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import PaintingTile from "../components/PaintingTile";
import SiteNav from "../components/SiteNav";
import { PAINTING_SORTS as SORTS, sortPaintings } from "../paintingSort";
import { useAuth } from "../services/auth";
import { getMuseum, getMuseumMap, getMuseumPaintings, getSeenInPerson, type MapMuseum } from "../services/museums";
import type { MuseumDetails, Painting } from "../types";
import NotFoundPage from "./NotFoundPage";
import styles from "./ArtistPage.module.css";

// Leaflet loads only when a museum page shows a map.
const MuseumMap = lazy(() => import("../components/MuseumMap"));

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ready"; museum: MuseumDetails; paintings: Painting[]; others: MapMuseum[] };

/** A museum's page, in the artist page's layout: details in the sidebar, paintings in the grid. */
export default function MuseumPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    // The page works without the other museums' pins.
    Promise.all([getMuseum(id), getMuseumPaintings(id), getMuseumMap().catch(() => [])])
      .then(([museum, paintings, others]) => {
        if (cancelled) return;
        setState(museum ? { status: "ready", museum, paintings, others } : { status: "missing" });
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
        {state.status === "ready" && <Museum museum={state.museum} paintings={state.paintings} others={state.others} />}
      </div>
    </div>
  );
}

function Museum({ museum, paintings, others }: { museum: MuseumDetails; paintings: Painting[]; others: MapMuseum[] }) {
  return (
    <main className={styles.layout}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <span className={styles.context}>Paintings at</span> {museum.name}
        </h1>
        <SeenHere museum={museum} />
      </header>
      <AboutMuseum museum={museum} others={others} />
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

function AboutMuseum({ museum, others }: { museum: MuseumDetails; others: MapMuseum[] }) {
  const facts: [string, string | undefined][] = [
    ["Address", museum.address],
    ["City", museum.city],
    ["Country", museum.country],
  ];
  // A plain search link: no embedded map and no API key.
  const where = [museum.address ?? museum.name, museum.city, museum.country].filter(Boolean).join(", ");
  // This museum's own pin is built from its page, so the map shows even if the list of pins is empty.
  const pins = useMemo(() => {
    if (museum.lat === undefined || museum.lon === undefined) return [];
    const here: MapMuseum = {
      id: museum.id,
      name: museum.name,
      city: museum.city,
      country: museum.country,
      lat: museum.lat,
      lon: museum.lon,
      paintingCount: museum.paintingCount,
      paintings: others.find((m) => m.id === museum.id)?.paintings ?? [],
    };
    return [here, ...others.filter((m) => m.id !== museum.id)];
  }, [museum, others]);
  return (
    <aside className={styles.aside} aria-labelledby="about-museum-heading">
      {pins.length > 0 && (
        <>
          <Suspense fallback={<div className={styles.sideMap} aria-busy="true" />}>
            <MuseumMap className={styles.sideMap} label={`Map of ${museum.name}`} museums={pins} focusId={museum.id} />
          </Suspense>
          <p className={styles.more}>
            <Link to={`/museums?museum=${encodeURIComponent(museum.id)}`} className={styles.moreLink}>
              See it on the museums map
            </Link>
          </p>
        </>
      )}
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
