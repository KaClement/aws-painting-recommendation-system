import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import PaintingImage from "../components/PaintingImage";
import StarRating, { Stars } from "../components/StarRating";
import { getFriendReviews, getPainting } from "../services/paintings";
import type { Painting, Review } from "../types";
import NotFoundPage from "./NotFoundPage";
import styles from "./PaintingPage.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "ready"; painting: Painting; reviews: Review[] };

// The viewer's own reactions. Local state only until the backend stores them.
interface Reactions {
  seen: boolean;
  wantToSee: boolean;
  liked: boolean;
  rating: number;
}

const initialReactions: Reactions = { seen: false, wantToSee: false, liked: false, rating: 0 };

export default function PaintingPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reactions, setReactions] = useState<Reactions>(initialReactions);
  const [notice, setNotice] = useState("");
  const imageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    setReactions(initialReactions);
    Promise.all([getPainting(id), getFriendReviews(id)]).then(([painting, reviews]) => {
      if (cancelled) return;
      setState(painting ? { status: "ready", painting, reviews } : { status: "missing" });
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (state.status === "ready") document.title = `${state.painting.name} · ${state.painting.artist.fullName}`;
  }, [state]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 2500);
    return () => window.clearTimeout(t);
  }, [notice]);

  if (state.status === "missing") return <NotFoundPage />;
  if (state.status === "loading") return <div className={styles.loading} aria-busy="true" />;

  const { painting, reviews } = state;
  const { artist, museum } = painting;

  const toggleSeen = () =>
    // Seeing a painting fulfils "want to see".
    setReactions((r) => ({ ...r, seen: !r.seen, wantToSee: r.seen ? r.wantToSee : false }));
  const toggleWant = () => setReactions((r) => ({ ...r, wantToSee: !r.wantToSee }));
  const toggleLike = () => setReactions((r) => ({ ...r, liked: !r.liked }));
  const setRating = (rating: number) => setReactions((r) => ({ ...r, rating }));

  async function share() {
    const url = window.location.href;
    const title = `${painting.name} by ${artist.fullName}`;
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

  function viewFullScreen() {
    imageRef.current?.requestFullscreen?.().catch(() => setNotice("Full screen isn’t available"));
  }

  return (
    <div className={styles.page}>
      <section className={styles.stage} aria-label="Painting">
        <div className={`container ${styles.stageBar}`}>
          <Link to="/" className={styles.back}>
            <Icon name="chevronLeft" size={18} />
            Back
          </Link>
          <div className={styles.stageTools}>
            <button type="button" className={styles.iconButton} aria-label="Share" onClick={share}>
              <Icon name="share" />
            </button>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="View full screen"
              onClick={viewFullScreen}
            >
              <Icon name="expand" />
            </button>
          </div>
        </div>
        <div ref={imageRef} className={styles.imageWrap}>
          <PaintingImage painting={painting} fit="contain" className={styles.image} />
        </div>
      </section>

      <div className={styles.actionBar}>
        <div className={`container ${styles.actionBarInner}`}>
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{painting.name}</h1>
            <p className={styles.byline}>
              <span className={styles.artistName}>{artist.fullName}</span>
              {" · "}
              {painting.style}
              {painting.subject ? ` · ${painting.subject}` : ""}
            </p>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.toggle}
              aria-pressed={reactions.seen}
              onClick={toggleSeen}
            >
              <Icon name="eye" size={18} />
              Seen
            </button>
            <button
              type="button"
              className={styles.toggle}
              aria-pressed={reactions.wantToSee}
              onClick={toggleWant}
            >
              <Icon name="bookmark" size={18} />
              Want to see
            </button>
            <button
              type="button"
              className={`${styles.toggle} ${styles.iconOnly}`}
              aria-pressed={reactions.liked}
              aria-label="Like"
              onClick={toggleLike}
            >
              <Icon name="heart" />
            </button>
            <button
              type="button"
              className={`${styles.toggle} ${styles.iconOnly}`}
              aria-label="Add to list"
              onClick={() => setNotice("Lists are coming soon")}
            >
              <Icon name="list" />
            </button>
            <span className={styles.divider} aria-hidden="true" />
            <StarRating value={reactions.rating} onChange={setRating} />
          </div>

          <button
            type="button"
            className={styles.reviewButton}
            onClick={() => setNotice("Reviews are coming soon")}
          >
            Review
          </button>
        </div>
      </div>

      <main className={`container ${styles.content}`}>
        <section className={styles.reviews} aria-labelledby="friends-heading">
          <h2 id="friends-heading" className={`eyebrow ${styles.sectionHeading}`}>
            From friends
          </h2>
          {reviews.length === 0 ? (
            <p className={styles.empty}>None of your friends have logged this painting yet.</p>
          ) : (
            reviews.map((review) => (
              <article key={review.id} className={styles.review}>
                <Avatar handle={review.friend.handle} color={review.friend.avatarColor} />
                <div className={styles.reviewBody}>
                  <p className={styles.reviewMeta}>
                    <strong>{review.friend.handle}</strong> <Stars value={review.rating} />
                    {" · "}
                    {review.seenInPerson ? "seen in person" : "online"}
                  </p>
                  <p className={styles.reviewText}>{review.text}</p>
                </div>
              </article>
            ))
          )}
        </section>

        <aside className={styles.details} aria-labelledby="details-heading">
          <h2 id="details-heading" className={`eyebrow ${styles.sectionHeading}`}>
            Details
          </h2>
          <dl className={styles.detailList}>
            <dt>Artist</dt>
            <dd>
              {artist.fullName}, {artist.nationality}, {artist.birth}–{artist.death}
            </dd>
            <dt>Style</dt>
            <dd>{painting.style}</dd>
            {painting.subject && (
              <>
                <dt>Subject</dt>
                <dd>{painting.subject}</dd>
              </>
            )}
            <dt>Museum</dt>
            <dd>{museum ? `${museum.name}, ${museum.city}` : "Not on public display"}</dd>
          </dl>
        </aside>
      </main>

      <div className={styles.toast} role="status" aria-live="polite">
        {notice && <span className={styles.toastInner}>{notice}</span>}
      </div>
    </div>
  );
}
