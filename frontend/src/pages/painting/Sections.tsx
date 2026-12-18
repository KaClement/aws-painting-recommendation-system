import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import Avatar from "../../components/Avatar";
import PaintingImage from "../../components/PaintingImage";
import PaintingTile from "../../components/PaintingTile";
import { Stars, StarRow, formatRating } from "../../components/StarRating";
import { artistPath, memberPath, museumPath, stylePath, subjectPath } from "../../links";
import { getPainting } from "../../services/paintings";
import type { Painting, PaintingList, RatingSummary, Review } from "../../types";
import styles from "../PaintingPage.module.css";

function Section({ id, title, children, className = "" }: { id: string; title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`${styles.section} ${className}`} aria-labelledby={id}>
      <h2 id={id} className={styles.sectionHeading}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/* ---------- Ratings ---------- */

/** `footer` replaces the painting's "Seen by / In lists" line, e.g. on a member's profile. */
export function RatingsSection({ summary, className, footer }: { summary: RatingSummary; className?: string; footer?: ReactNode }) {
  const { histogram, seenCount, listCount } = summary;
  const count = histogram.reduce((a, b) => a + b, 0);
  const average = count ? histogram.reduce((sum, n, i) => sum + n * (i + 1) * 0.5, 0) / count : 0;
  const max = Math.max(1, ...histogram);

  return (
    <Section id="ratings-heading" title="Ratings" className={className}>
      <div className={styles.ratings}>
        <div className={styles.average}>
          <span className={styles.averageNumber}>{count ? average.toFixed(1) : "–"}</span>
          <Stars value={Math.round(average * 2) / 2} size={14} />
          <span className={styles.averageCount}>{count.toLocaleString()} ratings</span>
        </div>
        <div className={styles.histogram}>
          <span className={styles.histEnd} aria-hidden="true">
            <StarRow value={0.5} size={10} />
          </span>
          <ol className={styles.bars} aria-label="Ratings from ½ to 5 stars">
            {histogram.map((n, i) => (
              <li
                key={i}
                style={{ height: `${Math.max(4, (n / max) * 100)}%` }}
                title={`${n.toLocaleString()} × ${formatRating((i + 1) * 0.5)}★`}
              >
                <span className="visually-hidden">
                  {formatRating((i + 1) * 0.5)} stars: {n.toLocaleString()}
                </span>
              </li>
            ))}
          </ol>
          <span className={styles.histEnd} aria-hidden="true">
            <StarRow value={5} size={10} />
          </span>
        </div>
      </div>
      {footer ?? (
        <p className={styles.counts}>
          Seen by <strong>{seenCount.toLocaleString()}</strong> · In <strong>{listCount}</strong>{" "}
          {listCount === 1 ? "list" : "lists"}
        </p>
      )}
    </Section>
  );
}

/* ---------- Reviews ---------- */

function ReviewItem({ review, actions }: { review: Review; actions?: ReactNode }) {
  return (
    <article className={styles.review}>
      <Avatar handle={review.friend.handle} color={review.friend.avatarColor} />
      <div className={styles.reviewBody}>
        <p className={styles.reviewMeta}>
          {review.authorHandle ? (
            <Link to={memberPath(review.authorHandle)}>
              <strong>{review.friend.handle}</strong>
            </Link>
          ) : (
            <strong>{review.friend.handle}</strong>
          )}
          {review.rating > 0 && (
            <>
              {" "}
              <Stars value={review.rating} />
            </>
          )}
          {actions}
        </p>
        <p className={styles.reviewText}>{review.text}</p>
      </div>
    </article>
  );
}

interface ReviewsSectionProps {
  /** Reviews by other members. */
  popular: Review[];
  myReview: Review | null;
  myRating: number;
  /** Returns false when the review was not sent (nobody is signed in): the draft stays. */
  onPost: (text: string) => boolean | void;
  onDelete: (reviewId: string) => void;
  className?: string;
}

export function ReviewsSection({
  popular,
  myReview,
  myRating,
  onPost,
  onDelete,
  className,
}: ReviewsSectionProps) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const showForm = !myReview || editing;

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (onPost(text) === false) return;
    setDraft("");
    setEditing(false);
  }

  return (
    <Section id="reviews-heading" title="Reviews" className={className}>
      {showForm ? (
        <form className={styles.writeReview} onSubmit={submit}>
          <label htmlFor="review-text" className={styles.writeLabel}>
            Your review
            <span className={styles.writeRating}>
              {myRating > 0 ? <Stars value={myRating} /> : "Rate it with the stars above"}
            </span>
          </label>
          <textarea
            id="review-text"
            rows={3}
            placeholder="What stayed with you?"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className={styles.writeFooter}>
            <span className={styles.writeHint} />
            {editing && (
              <button type="button" className={styles.textButton} onClick={() => setEditing(false)}>
                Cancel
              </button>
            )}
            <button type="submit" className={styles.postButton} disabled={!draft.trim()}>
              {editing ? "Save" : "Post"}
            </button>
          </div>
        </form>
      ) : (
        <ReviewItem
          review={myReview!}
          actions={
            <span className={styles.reviewActions}>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  setDraft(myReview!.text);
                  setEditing(true);
                }}
              >
                Edit
              </button>
              <button type="button" className={styles.textButton} onClick={() => onDelete(myReview!.id)}>
                Delete
              </button>
            </span>
          }
        />
      )}

      <h3 className={styles.subHeading}>Popular</h3>
      {popular.length === 0 ? (
        <p className={styles.empty}>No reviews from other members yet.</p>
      ) : (
        popular.map((r) => <ReviewItem key={r.id} review={r} />)
      )}
    </Section>
  );
}

/* ---------- About ---------- */

export function AboutSection({ painting, className }: { painting: Painting; className?: string }) {
  if (!painting.description) return null;
  return (
    <Section id="about-heading" title="About this painting" className={className}>
      <p className={styles.about}>{painting.description}</p>
    </Section>
  );
}

/* ---------- Where to see it ---------- */

export function WhereSection({ painting, className }: { painting: Painting; className?: string }) {
  const { museum, onDisplay } = painting;
  return (
    <Section id="where-heading" title="Where to see it" className={className}>
      {museum ? (
        <div className={styles.where}>
          <Link to={museumPath(museum.id)} className={`${styles.link} ${styles.museumName}`}>
            {museum.name}
          </Link>
          {(museum.city || museum.address || museum.country) && (
            <span className={styles.museumPlace}>{[museum.address, museum.city, museum.country].filter(Boolean).join(", ")}</span>
          )}
          {onDisplay !== undefined && (
            <span className={`${styles.status} ${onDisplay ? styles.statusOn : ""}`}>
              {onDisplay ? "On display" : "Not on display right now"}
            </span>
          )}
        </div>
      ) : (
        <p className={styles.empty}>Not in a public collection, so it can only be seen online.</p>
      )}
    </Section>
  );
}

/* ---------- Details ---------- */

function artistFacts(artist: Painting["artist"]): string {
  const years = artist.birth && artist.death ? `${artist.birth}–${artist.death}` : undefined;
  const facts = [artist.nationality, years].filter(Boolean).join(", ");
  return facts ? `, ${facts}` : "";
}

export function DetailsSection({ painting, className }: { painting: Painting; className?: string }) {
  const { artist, museum } = painting;
  return (
    <Section id="details-heading" title="Details" className={className}>
      <dl className={styles.detailList}>
        <dt>Artist</dt>
        <dd>
          {artist.id ? (
            <Link to={artistPath(artist.id)} className={styles.link}>
              {artist.fullName}
            </Link>
          ) : (
            artist.fullName
          )}
          {artistFacts(artist)}
        </dd>
        {painting.year && (
          <>
            <dt>Year</dt>
            <dd>{painting.year}</dd>
          </>
        )}
        {painting.style && (
          <>
            <dt>Style</dt>
            <dd>
              <Link to={stylePath(painting.style)} className={styles.link}>
                {painting.style}
              </Link>
            </dd>
          </>
        )}
        {painting.subject && (
          <>
            <dt>Subject</dt>
            <dd>
              <Link to={subjectPath(painting.subject)} className={styles.link}>
                {painting.subject}
              </Link>
            </dd>
          </>
        )}
        <dt>Museum</dt>
        <dd>
          {museum ? (
            <>
              <Link to={museumPath(museum.id)} className={styles.link}>
                {museum.name}
              </Link>
              {[museum.city, museum.country].filter(Boolean).map((part) => `, ${part}`)}
            </>
          ) : (
            "Not in a public collection"
          )}
        </dd>
      </dl>
    </Section>
  );
}

/* ---------- Painting rows ---------- */

export function PaintingRow({ id, title, paintings }: { id: string; title: ReactNode; paintings: Painting[] }) {
  if (paintings.length === 0) return null;
  return (
    <Section id={id} title={title} className={styles.wide}>
      <div className={styles.tiles}>
        {paintings.map((p) => (
          <PaintingTile key={p.id} painting={p} />
        ))}
      </div>
    </Section>
  );
}

/* ---------- Lists that include it ---------- */

function ListCard({ list }: { list: PaintingList }) {
  const [covers, setCovers] = useState<Painting[]>([]);
  const coverIds = list.paintingIds.slice(0, 3).join(",");
  useEffect(() => {
    let cancelled = false;
    Promise.all(coverIds.split(",").filter(Boolean).map(getPainting))
      .then((found) => {
        if (!cancelled) setCovers(found.filter((p): p is Painting => Boolean(p)));
      })
      .catch(() => {}); // covers are decorative: show the card without them
    return () => {
      cancelled = true;
    };
  }, [coverIds]);

  return (
    <article className={styles.listCard}>
      <div className={styles.listCovers} aria-hidden="true">
        {covers.map((p) => (
          <PaintingImage key={p.id} painting={p} decorative className={styles.listCover} />
        ))}
      </div>
      <h3 className={styles.listTitle}>{list.name}</h3>
      <p className={styles.listMeta}>
        by {list.owner.handle} · {list.paintingIds.length} {list.paintingIds.length === 1 ? "painting" : "paintings"}
      </p>
    </article>
  );
}

export function ListsSection({ lists }: { lists: PaintingList[] }) {
  if (lists.length === 0) return null;
  return (
    <Section id="lists-heading" title="Lists that include it" className={styles.wide}>
      <div className={styles.listCards}>
        {lists.map((list) => (
          <ListCard key={list.id} list={list} />
        ))}
      </div>
    </Section>
  );
}

/* ---------- Credits ---------- */

/** Wikidata's data is CC0; the image's author and licence are on its Commons page. */
export function CreditsSection({ painting }: { painting: Painting }) {
  return (
    <p className={styles.credits}>
      Details from{" "}
      <a href={`https://www.wikidata.org/wiki/${painting.id}`} className={styles.link}>
        Wikidata
      </a>{" "}
      (CC0).
      {painting.commonsUrl && (
        <>
          {" "}
          Image from{" "}
          <a href={painting.commonsUrl} className={styles.link}>
            Wikimedia Commons
          </a>
          ; author and licence on that page.
        </>
      )}
    </p>
  );
}
