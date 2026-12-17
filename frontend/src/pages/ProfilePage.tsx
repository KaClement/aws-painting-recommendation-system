import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import Avatar from "../components/Avatar";
import PaintingTile from "../components/PaintingTile";
import SiteNav from "../components/SiteNav";
import { StarRow, Stars, formatRating } from "../components/StarRating";
import { memberPath } from "../links";
import { friendOf } from "../services/member";
import { promptSignIn, useAuth } from "../services/auth";
import {
  getActivity,
  getProfile,
  getProfileLists,
  getProfileReviews,
  getShelf,
  type Activity,
  type Profile,
  type ProfileList,
  type ProfileReview,
  type ShelfItem,
  type ShelfKind,
} from "../services/profile";
import type { Painting } from "../types";
import EditProfile from "./profile/EditProfile";
import NotFoundPage from "./NotFoundPage";
import styles from "./ProfilePage.module.css";

type TabId = "activity" | "seen" | "liked" | "rated" | "reviews" | "lists" | "watchlist" | "viewed";

/** /profile: your own page when signed in, else the sign-in prompt. */
export function OwnProfileRedirect() {
  const { status, member } = useAuth();
  useEffect(() => {
    if (status === "ready" && !member) promptSignIn();
  }, [status, member]);
  if (member?.handle) return <Navigate to={memberPath(member.handle)} replace />;
  return (
    <div>
      <SiteNav className={styles.nav} />
      <main className="container">
        <p className={styles.note}>{status === "loading" || member ? "Loading…" : "Sign in to see your profile."}</p>
      </main>
    </div>
  );
}

function useLoaded<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ status: "loading" } | { status: "error" } | { status: "ready"; data: T }>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    load()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export default function ProfilePage() {
  const { handle = "" } = useParams();
  const { member } = useAuth();
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const profile = useLoaded(() => getProfile(handle), [handle, version, member?.id]);

  useEffect(() => {
    document.title = profile.status === "ready" && profile.data ? `${profile.data.name} · Videre` : "Videre";
    setEditing(false);
  }, [profile, handle]);

  if (profile.status === "loading") return <div className={styles.loading} />;
  if (profile.status === "error") {
    return (
      <div>
        <SiteNav className={styles.nav} />
        <main className="container">
          <p className={styles.note}>This profile couldn’t be loaded. Try again in a moment.</p>
        </main>
      </div>
    );
  }
  if (!profile.data) return <NotFoundPage />;
  const p = profile.data;

  return (
    <div className={styles.page}>
      <SiteNav className={styles.nav} />
      <main className="container">
        {editing ? (
          <EditProfile
            profile={p}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              setVersion((v) => v + 1);
            }}
          />
        ) : (
          <>
            <Header profile={p} onEdit={() => setEditing(true)} />
            <Favourites profile={p} />
            <div className={styles.body}>
              <Tabs profile={p} />
              <RatingsAside profile={p} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/* ---------- Header ---------- */

function websiteLabel(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Only http(s) addresses become links; anything else is shown as text. */
function isWebAddress(url: string) {
  try {
    return ["http:", "https:"].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

function Header({ profile: p, onEdit }: { profile: Profile; onEdit: () => void }) {
  const banner = p.favourites.find((f) => f.id === p.bannerPaintingId);
  const since = p.memberSince.toLocaleDateString("en", { month: "long", year: "numeric" });
  const stats: [string, number][] = [
    ["Seen", p.counts.seen],
    ["Liked", p.counts.liked],
    ["Rated", p.counts.rated],
    ["Reviews", p.counts.reviews],
    ["Lists", p.counts.lists],
  ];
  return (
    <header className={styles.header}>
      <div className={styles.banner} data-empty={!banner?.imageUrl || undefined}>
        {banner?.imageUrl && <img src={banner.imageUrl} alt="" />}
      </div>
      <div className={styles.identity}>
        {p.avatarUrl ? (
          <img src={p.avatarUrl} alt="" width={88} height={88} className={styles.picture} referrerPolicy="no-referrer" />
        ) : (
          <Avatar handle={p.name} color={friendOf(p.handle).avatarColor} size={88} />
        )}
        <div className={styles.who}>
          <h1 className={styles.name}>{p.name}</h1>
          <p className={styles.meta}>
            @{p.handle} · Member since {since}
          </p>
          {p.bio && <p className={styles.bio}>{p.bio}</p>}
          {(p.location || p.website) && (
            <p className={styles.meta}>
              {p.location}
              {p.location && p.website && " · "}
              {p.website &&
                (isWebAddress(p.website) ? (
                  <a href={p.website} rel="nofollow noopener noreferrer" target="_blank">
                    {websiteLabel(p.website)}
                  </a>
                ) : (
                  p.website
                ))}
            </p>
          )}
        </div>
        <ul className={styles.stats} aria-label="Totals">
          {stats.map(([label, n]) => (
            <li key={label}>
              <strong>{n.toLocaleString()}</strong> {label}
            </li>
          ))}
        </ul>
        {p.isOwner && (
          <button type="button" className={styles.edit} onClick={onEdit}>
            Edit profile
          </button>
        )}
      </div>
    </header>
  );
}

function Favourites({ profile: p }: { profile: Profile }) {
  if (p.favourites.length === 0) {
    return p.isOwner ? (
      <p className={styles.note}>Pick up to four favourites from paintings you have seen: use Edit profile.</p>
    ) : null;
  }
  return (
    <section aria-labelledby="favourites-heading" className={styles.favourites}>
      <h2 id="favourites-heading" className={styles.sectionHeading}>
        Favourite paintings
      </h2>
      <ul className={styles.tiles}>
        {p.favourites.map((f) => (
          <li key={f.id}>
            <PaintingTile painting={f} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Tabs ---------- */

function Tabs({ profile: p }: { profile: Profile }) {
  const [params, setParams] = useSearchParams();
  const tabs: { id: TabId; label: string; count?: number | null }[] = [
    { id: "activity", label: "Activity" },
    { id: "seen", label: "Seen", count: p.counts.seen },
    { id: "liked", label: "Liked", count: p.counts.liked },
    { id: "rated", label: "Rated", count: p.counts.rated },
    { id: "reviews", label: "Reviews", count: p.counts.reviews },
    { id: "lists", label: "Lists", count: p.counts.lists },
    ...(p.isOwner
      ? ([
          { id: "watchlist", label: "Watchlist", count: p.counts.watchlist },
          { id: "viewed", label: "Viewed", count: p.counts.viewed },
        ] as const)
      : []),
  ];
  const wanted = params.get("tab");
  const current = tabs.find((t) => t.id === wanted)?.id ?? "activity";

  return (
    <section className={styles.tabs}>
      <div role="tablist" aria-label="Profile sections" className={styles.tablist}>
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            id={`tab-${t.id}`}
            aria-selected={t.id === current}
            aria-controls="tabpanel"
            className={styles.tab}
            onClick={() => setParams(t.id === "activity" ? {} : { tab: t.id }, { replace: true })}
          >
            {t.label}
            {t.count != null && <span className={styles.count}>{t.count.toLocaleString()}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${current}`} className={styles.panel}>
        <Panel profile={p} tab={current} />
      </div>
    </section>
  );
}

function Loaded<T>({ state, children }: { state: ReturnType<typeof useLoaded<T>>; children: (data: T) => ReactNode }) {
  if (state.status === "loading") return <p className={styles.note}>Loading…</p>;
  if (state.status === "error") return <p className={styles.note}>This couldn’t be loaded.</p>;
  return <>{children(state.data)}</>;
}

function Panel({ profile: p, tab }: { profile: Profile; tab: TabId }) {
  switch (tab) {
    case "activity":
      return <ActivityPanel profile={p} />;
    case "reviews":
      return <ReviewsPanel profile={p} />;
    case "lists":
      return <ListsPanel profile={p} />;
    default:
      return <ShelfPanel profile={p} kind={tab} />;
  }
}

const EMPTY: Record<TabId, (p: Profile) => string> = {
  activity: (p) => (p.isOwner ? "Nothing yet. Mark a painting seen, like it or rate it and it shows here." : "No activity yet."),
  seen: (p) => (p.isOwner ? "You haven’t marked a painting seen yet." : "No paintings seen yet."),
  liked: (p) => (p.isOwner ? "You haven’t liked a painting yet." : "No liked paintings yet."),
  rated: (p) => (p.isOwner ? "You haven’t rated a painting yet." : "No ratings yet."),
  reviews: (p) => (p.isOwner ? "You haven’t written a review yet." : "No reviews yet."),
  lists: (p) => (p.isOwner ? "You haven’t made a list yet." : "No lists yet."),
  watchlist: () => "Your watchlist is empty. Marking a painting seen takes it off.",
  viewed: () => "Paintings whose page you open show here.",
};

function Empty({ profile, tab }: { profile: Profile; tab: TabId }) {
  return <p className={styles.note}>{EMPTY[tab](profile)}</p>;
}

function ShelfPanel({ profile: p, kind }: { profile: Profile; kind: ShelfKind }) {
  const state = useLoaded(() => getShelf(p.handle, kind), [p.handle, kind]);
  return (
    <>
      {(kind === "watchlist" || kind === "viewed") && (
        <p className={styles.private}>
          {kind === "watchlist" ? "Only you see your watchlist." : "Only you see this: paintings whose page you opened."}
        </p>
      )}
      <Loaded state={state}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty profile={p} tab={kind} />
          ) : (
            <ul className={styles.shelf}>
              {rows.map((row) => (
                <li key={row.painting.id}>
                  <PaintingTile painting={row.painting} />
                  <ShelfCaption kind={kind} row={row} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}

const HOW: Record<string, string> = { "in-person": "in person", online: "online" };

function relative(date: Date) {
  const days = Math.round((date.getTime() - Date.now()) / 86_400_000);
  if (Math.abs(days) < 1) return "today";
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (Math.abs(days) < 30) return rtf.format(days, "day");
  if (Math.abs(days) < 365) return rtf.format(Math.round(days / 30), "month");
  return rtf.format(Math.round(days / 365), "year");
}

function ShelfCaption({ kind, row }: { kind: ShelfKind; row: ShelfItem }) {
  if (kind === "viewed") {
    return (
      <span className={styles.caption}>
        Opened {row.viewCount} {row.viewCount === 1 ? "time" : "times"}
        {row.lastSeenAt && ` · last ${relative(row.lastSeenAt)}`}
      </span>
    );
  }
  if (kind === "liked" || kind === "watchlist") return null;
  return (
    <span className={styles.caption}>
      {row.rating > 0 && <Stars value={row.rating} size={12} />}
      {kind === "seen" && row.seenHow && ` ${HOW[row.seenHow]}`}
      {kind === "rated" && row.seenHow && ` · ${HOW[row.seenHow]}`}
    </span>
  );
}

function PaintingLink({ painting }: { painting: Painting }) {
  return <Link to={`/paintings/${painting.id}`}>{painting.name}</Link>;
}

function ActivityPanel({ profile: p }: { profile: Profile }) {
  const state = useLoaded(() => getActivity(p.handle), [p.handle]);
  return (
    <Loaded state={state}>
      {(rows) =>
        rows.length === 0 ? (
          <Empty profile={p} tab="activity" />
        ) : (
          <ol className={styles.activity}>
            {rows.map((a) => (
              <li key={a.id}>
                <ActivityLine activity={a} />
                <time dateTime={a.createdAt.toISOString()}>{relative(a.createdAt)}</time>
              </li>
            ))}
          </ol>
        )
      }
    </Loaded>
  );
}

function ActivityLine({ activity: a }: { activity: Activity }) {
  const painting = <PaintingLink painting={a.painting} />;
  switch (a.kind) {
    case "like":
      return <span>Liked {painting}</span>;
    case "seen":
      return <span>Saw {painting}</span>;
    case "rate":
      return (
        <span>
          Rated {painting} <Stars value={a.rating} />
        </span>
      );
    case "review":
      return <span>Reviewed {painting}</span>;
    case "list_add":
      return (
        <span>
          Added {painting} to {a.listName ?? "a list"}
        </span>
      );
    case "watchlist":
      return (
        <span>
          Added {painting} to your watchlist <em className={styles.onlyYou}>only you</em>
        </span>
      );
  }
}

function ReviewsPanel({ profile: p }: { profile: Profile }) {
  const state = useLoaded<ProfileReview[]>(() => getProfileReviews(p.handle), [p.handle]);
  return (
    <Loaded state={state}>
      {(rows) =>
        rows.length === 0 ? (
          <Empty profile={p} tab="reviews" />
        ) : (
          <ul className={styles.reviews}>
            {rows.map((r) => (
              <li key={r.id}>
                <h3>
                  <PaintingLink painting={r.painting} /> {r.rating > 0 && <Stars value={r.rating} />}
                </h3>
                {r.seenHow && <p className={styles.caption}>Seen {HOW[r.seenHow]}</p>}
                <p className={styles.reviewText}>{r.text}</p>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

function ListsPanel({ profile: p }: { profile: Profile }) {
  const state = useLoaded<ProfileList[]>(() => getProfileLists(p.handle), [p.handle]);
  return (
    <Loaded state={state}>
      {(rows) =>
        rows.length === 0 ? (
          <Empty profile={p} tab="lists" />
        ) : (
          <ul className={styles.lists}>
            {rows.map((l) => (
              <li key={l.id}>
                <h3>{l.name}</h3>
                <p className={styles.caption}>
                  {l.paintingCount} {l.paintingCount === 1 ? "painting" : "paintings"}
                </p>
                <ul className={styles.cover}>
                  {l.paintings.map((x) => (
                    <li key={x.id}>
                      <PaintingTile painting={x} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

/* ---------- Ratings aside ---------- */

function RatingsAside({ profile: p }: { profile: Profile }) {
  const total = p.histogram.reduce((a, b) => a + b, 0);
  const average = total ? p.histogram.reduce((sum, n, i) => sum + n * (i + 1) * 0.5, 0) / total : 0;
  const max = Math.max(1, ...p.histogram);
  const split = p.inPerson + p.online;
  return (
    <aside className={styles.aside} aria-labelledby="ratings-heading">
      <h2 id="ratings-heading" className={styles.sectionHeading}>
        Ratings
      </h2>
      <div className={styles.average}>
        <span className={styles.averageNumber}>{total ? average.toFixed(1) : "–"}</span>
        <Stars value={Math.round(average * 2) / 2} />
        <span className={styles.caption}>{total.toLocaleString()} {total === 1 ? "rating" : "ratings"}</span>
      </div>
      <div className={styles.histogram}>
        <StarRow value={0.5} size={10} />
        <ol className={styles.bars} aria-label="Ratings from ½ to 5 stars">
          {p.histogram.map((n, i) => (
            <li key={i} style={{ height: `${Math.max(4, (n / max) * 100)}%` }} title={`${n} × ${formatRating((i + 1) * 0.5)}★`}>
              <span className="visually-hidden">
                {formatRating((i + 1) * 0.5)} stars: {n}
              </span>
            </li>
          ))}
        </ol>
        <StarRow value={5} size={10} />
      </div>
      <p className={styles.caption}>
        {split === 0 ? "No paintings seen yet" : `${p.inPerson} in person · ${p.online} online`}
      </p>
      {split > 0 && (
        <div className={styles.split} aria-hidden="true">
          <span style={{ flexGrow: p.inPerson }} />
          <span style={{ flexGrow: p.online }} />
        </div>
      )}
    </aside>
  );
}
