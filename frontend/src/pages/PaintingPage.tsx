import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Icon from "../components/Icon";
import PaintingImage from "../components/PaintingImage";
import SiteNav from "../components/SiteNav";
import {
  addToList,
  createList as createMyList,
  deleteReview,
  emptyReactions,
  getListsWithPainting,
  getMyLists,
  getMyReactions,
  getRatingSummary,
  getReviews,
  postReview as saveReview,
  recordView,
  removeFromList,
  saveMyReactions,
  type Reactions,
} from "../services/member";
import { artistPath } from "../links";
import { getMoreByArtist, getPainting, getSimilarPaintings } from "../services/paintings";
import { promptSignIn, useAuth } from "../services/auth";
import type { Painting, PaintingList, RatingSummary, Review } from "../types";
import NotFoundPage from "./NotFoundPage";
import ActionBar from "./painting/ActionBar";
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
  summary: RatingSummary;
  similar: Painting[];
  byArtist: Painting[];
  lists: PaintingList[];
}

type LoadState = { status: "loading" } | { status: "missing" } | { status: "error" } | { status: "ready"; data: PageData };

async function loadPage(id: string): Promise<PageData | undefined> {
  const painting = await getPainting(id);
  if (!painting) return undefined;
  const [summary, similar, byArtist, lists] = await Promise.all([
    getRatingSummary(id),
    // Optional rows: a failure here leaves the row out instead of the whole page.
    getSimilarPaintings(id).catch(() => []),
    getMoreByArtist(id, painting.artist.id).catch(() => []),
    getListsWithPainting(id),
  ]);
  return { painting, summary, similar, byArtist, lists };
}

export default function PaintingPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reactions, setReactions] = useState<Reactions>(emptyReactions);
  const [myLists, setMyLists] = useState<PaintingList[]>([]);
  const [myReview, setMyReview] = useState<Review | null>(null);
  const [otherReviews, setOtherReviews] = useState<Review[]>([]);
  const [notice, setNotice] = useState("");
  const { status: authStatus, member } = useAuth();
  const memberId = member?.id ?? null;
  const imageRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    setReactions(emptyReactions);
    setMyReview(null);
    setOtherReviews([]);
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
    if (!memberId) return;
    getMyLists().then(setMyLists).catch(() => setNotice("Your lists couldn’t be loaded"));
  }, [memberId]);

  // The member's own data. A failure leaves the page readable, just without it.
  useEffect(() => {
    if (authStatus === "loading") return;
    let cancelled = false;
    if (memberId) {
      getMyReactions(id)
        .then((r) => !cancelled && setReactions(r))
        .catch(() => {});
    }
    getReviews(id)
      .then((r) => {
        if (cancelled) return;
        setMyReview(r.mine);
        setOtherReviews(r.others);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, authStatus, memberId]);

  // One view per open of this page: the ref keeps React's development double-run of
  // effects from counting twice, and a later visit mounts the page again, so it counts.
  const viewedId = useRef<string | null>(null);
  useEffect(() => {
    if (!memberId || viewedId.current === id) return;
    viewedId.current = id;
    recordView(id).catch(() => {});
  }, [id, memberId]);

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

  /** Counts and list cards that other changes can move: reload them after a save. */
  const refreshShared = useCallback(() => {
    Promise.all([getRatingSummary(id), getListsWithPainting(id)])
      .then(([summary, lists]) =>
        setState((s) => (s.status === "ready" ? { status: "ready", data: { ...s.data, summary, lists } } : s)),
      )
      .catch(() => {});
  }, [id]);

  const updateReactions = useCallback(
    (patch: Partial<Reactions>) => {
      if (!memberId) return promptSignIn();
      setReactions((r) => ({ ...r, ...patch }));
      saveMyReactions(id, patch)
        .then((saved) => {
          setReactions(saved);
          refreshShared();
        })
        .catch(() => {
          setNotice("Couldn’t save that");
          getMyReactions(id).then(setReactions).catch(() => {});
        });
    },
    [id, refreshShared, memberId],
  );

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

  const { painting, summary, similar, byArtist, lists } = state.data;

  function replaceList(saved: PaintingList) {
    setMyLists((all) => all.map((l) => (l.id === saved.id ? saved : l)));
    refreshShared();
  }

  function toggleList(listId: string) {
    if (!memberId) return promptSignIn();
    const list = myLists.find((l) => l.id === listId);
    if (!list) return;
    const save = list.paintingIds.includes(painting.id) ? removeFromList : addToList;
    save(listId, painting.id)
      .then(replaceList)
      .catch(() => setNotice("Couldn’t update the list"));
  }

  function createList(name: string) {
    if (!memberId) return promptSignIn();
    createMyList(name)
      .then((created) => addToList(created.id, painting.id))
      .then((saved) => {
        setMyLists((all) => [...all, saved]);
        setNotice(`Added to “${saved.name}”`);
        refreshShared();
      })
      .catch(() => setNotice("Couldn’t create the list (is the name already used?)"));
  }

  async function reloadReviews() {
    const [reviews, saved] = await Promise.all([getReviews(id), getMyReactions(id)]);
    setMyReview(reviews.mine);
    setOtherReviews(reviews.others);
    setReactions(saved);
    refreshShared();
  }

  function postReview(text: string) {
    if (!memberId) {
      promptSignIn();
      return false;
    }
    // The server marks the painting seen, which is why the state is read back.
    saveReview(id, text)
      .then(reloadReviews)
      .catch(() => setNotice("Couldn’t post the review"));
  }

  function removeReview(reviewId: string) {
    if (!memberId) return promptSignIn();
    deleteReview(reviewId)
      .then(reloadReviews)
      .catch(() => setNotice("Couldn’t delete the review"));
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
        <div ref={imageRef} className={styles.imageWrap} data-ad-anchor>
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
          popular={otherReviews}
          myReview={myReview}
          myRating={reactions.rating}
          onPost={postReview}
          onDelete={removeReview}
        />
        <WhereSection painting={painting} className={styles.areaWhere} />
        <DetailsSection painting={painting} className={styles.areaDetails} />
        <PaintingRow id="similar-heading" title="Similar paintings" paintings={similar} />
        <PaintingRow
          id="artist-heading"
          title={
            <>
              More by{" "}
              {painting.artist.id ? (
                <Link to={artistPath(painting.artist.id)} className={styles.link}>
                  {painting.artist.fullName}
                </Link>
              ) : (
                painting.artist.fullName
              )}
            </>
          }
          paintings={byArtist}
        />
        <ListsSection lists={lists} />
        <CreditsSection painting={painting} />
      </main>

      <div className={styles.toast} role="status" aria-live="polite">
        {notice && <span className={styles.toastInner}>{notice}</span>}
      </div>
    </div>
  );
}
