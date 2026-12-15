import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import Icon from "../components/Icon";
import PaintingImage from "../components/PaintingImage";
import SiteNav from "../components/SiteNav";
import { me } from "../services/mockData";
import {
  getListsWithPainting,
  getMoreByArtist,
  getMyLists,
  getPainting,
  getPopularReviews,
  getRatingSummary,
  getSimilarPaintings,
} from "../services/paintings";
import type { Painting, PaintingList, RatingSummary, Review } from "../types";
import NotFoundPage from "./NotFoundPage";
import ActionBar, { initialReactions, type Reactions } from "./painting/ActionBar";
import {
  AboutSection,
  CreditsSection,
  DetailsSection,
  ListsSection,
  PaintingRow,
  RatingsSection,
  ReviewsSection,
  WhereSection,
} from "./painting/Sections";
import styles from "./PaintingPage.module.css";

interface PageData {
  painting: Painting;
  popularReviews: Review[];
  summary: RatingSummary;
  similar: Painting[];
  byArtist: Painting[];
  lists: PaintingList[];
}

type LoadState = { status: "loading" } | { status: "missing" } | { status: "error" } | { status: "ready"; data: PageData };

async function loadPage(id: string): Promise<PageData | undefined> {
  const painting = await getPainting(id);
  if (!painting) return undefined;
  const [popularReviews, summary, similar, byArtist, lists] = await Promise.all([
    getPopularReviews(id),
    getRatingSummary(id),
    // Optional rows: a failure here leaves the row out instead of the whole page.
    getSimilarPaintings(id).catch(() => []),
    getMoreByArtist(id, painting.artist.id).catch(() => []),
    getListsWithPainting(id),
  ]);
  return { painting, popularReviews, summary, similar, byArtist, lists };
}

export default function PaintingPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reactions, setReactions] = useState<Reactions>(initialReactions);
  const [myLists, setMyLists] = useState<PaintingList[]>([]);
  const [myReview, setMyReview] = useState<Review | null>(null);
  const [notice, setNotice] = useState("");
  const imageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    setReactions(initialReactions);
    setMyReview(null);
    loadPage(id)
      .then((data) => {
        if (!cancelled) setState(data ? { status: "ready", data } : { status: "missing" });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    getMyLists().then(setMyLists);
  }, []);

  useEffect(() => {
    if (state.status === "ready") {
      const { painting } = state.data;
      document.title = `${painting.name} · ${painting.artist.fullName}`;
      window.scrollTo(0, 0);
    }
  }, [state]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 2500);
    return () => window.clearTimeout(t);
  }, [notice]);

  // The stage fills the first screen minus the action bar, so everything else
  // only appears on scroll. The bar's height changes as it wraps.
  useEffect(() => {
    const bar = barRef.current;
    const page = pageRef.current;
    if (!bar || !page) return;
    const ro = new ResizeObserver(() => page.style.setProperty("--bar-h", `${bar.offsetHeight}px`));
    ro.observe(bar);
    return () => ro.disconnect();
  }, [state.status]);

  const updateReactions = useCallback((update: (r: Reactions) => Reactions) => setReactions(update), []);

  if (state.status === "missing") return <NotFoundPage />;
  if (state.status === "error") {
    return (
      <main className="container" style={{ minHeight: "60vh", display: "flex", flexDirection: "column", justifyContent: "center", gap: 12 }}>
        <h1 style={{ margin: 0, fontSize: 28 }}>The catalogue couldn’t be reached.</h1>
        <p style={{ margin: 0, color: "var(--muted)" }}>Try again in a moment.</p>
      </main>
    );
  }
  if (state.status === "loading") return <div className={styles.loading} aria-busy="true" />;

  const { painting, popularReviews, summary, similar, byArtist, lists } = state.data;

  function toggleList(listId: string) {
    setMyLists((all) =>
      all.map((l) =>
        l.id !== listId
          ? l
          : {
              ...l,
              paintingIds: l.paintingIds.includes(painting.id)
                ? l.paintingIds.filter((p) => p !== painting.id)
                : [...l.paintingIds, painting.id],
            },
      ),
    );
  }

  function createList(name: string) {
    setMyLists((all) => [...all, { id: `new-${Date.now()}`, name, owner: me, paintingIds: [painting.id] }]);
    setNotice(`Added to “${name}”`);
  }

  function postReview(text: string) {
    setMyReview({
      id: "mine",
      friend: me,
      rating: reactions.rating,
      seenInPerson: reactions.seenHow ? reactions.seenHow === "in-person" : undefined,
      text,
    });
    // Writing a review means you've seen it.
    if (!reactions.seen) setReactions((r) => ({ ...r, seen: true, watchlist: false }));
  }

  async function share() {
    const url = window.location.href;
    const title = `${painting.name} by ${painting.artist.fullName}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(url);
        setNotice("Link copied");
      }
    } catch {
      // User cancelled the share sheet: nothing to do.
    }
  }

  function toggleFullScreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    imageRef.current?.requestFullscreen?.().catch(() => setNotice("Full screen isn’t available"));
  }

  return (
    <div ref={pageRef} className={styles.page}>
      <section className={styles.stage} aria-label="Painting">
        <SiteNav className={styles.stageBar} />
        <div ref={imageRef} className={styles.imageWrap}>
          <PaintingImage painting={painting} fit="contain" className={styles.image} />
          {/* Bottom-right of the painting; shown on hover or keyboard focus. */}
          <div className={styles.imageTools}>
            <button type="button" className={styles.iconButton} aria-label="Share" onClick={share}>
              <Icon name="share" />
            </button>
            <button type="button" className={styles.iconButton} aria-label="Toggle full screen" onClick={toggleFullScreen}>
              <Icon name="expand" />
            </button>
          </div>
        </div>
      </section>

      <ActionBar
        painting={painting}
        reactions={reactions}
        onReactionsChange={updateReactions}
        myLists={myLists}
        onToggleList={toggleList}
        onCreateList={createList}
        barRef={barRef}
      />

      <main className={`container ${styles.content}`}>
        <AboutSection painting={painting} className={styles.areaAbout} />
        <RatingsSection summary={summary} className={styles.areaRatings} />
        <ReviewsSection
          className={styles.areaReviews}
          popular={popularReviews}
          myReview={myReview}
          myRating={reactions.rating}
          onPost={postReview}
          onDelete={() => setMyReview(null)}
        />
        <WhereSection painting={painting} className={styles.areaWhere} />
        <DetailsSection painting={painting} className={styles.areaDetails} />
        <PaintingRow id="similar-heading" title="Similar paintings" paintings={similar} />
        <PaintingRow id="artist-heading" title={`More by ${painting.artist.fullName}`} paintings={byArtist} />
        <ListsSection lists={lists} />
        <CreditsSection painting={painting} />
      </main>

      <div className={styles.toast} role="status" aria-live="polite">
        {notice && <span className={styles.toastInner}>{notice}</span>}
      </div>
    </div>
  );
}
