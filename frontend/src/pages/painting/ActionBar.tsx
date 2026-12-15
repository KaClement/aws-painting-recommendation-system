import { useState, type FormEvent, type Ref } from "react";
import { Link } from "react-router-dom";
import Icon from "../../components/Icon";
import Popover from "../../components/Popover";
import StarRating from "../../components/StarRating";
import { artistPath, stylePath, subjectPath } from "../../links";
import type { Painting, PaintingList, SeenHow } from "../../types";
import styles from "../PaintingPage.module.css";

/** The viewer's own reactions. Local state only until the backend stores them. */
export interface Reactions {
  seen: boolean;
  seenHow: SeenHow | null;
  /** yyyy-mm-dd, or "" when not given. */
  seenOn: string;
  watchlist: boolean;
  rating: number;
}

export const initialReactions: Reactions = {
  seen: false,
  seenHow: null,
  seenOn: "",
  watchlist: false,
  rating: 0,
};

interface ActionBarProps {
  painting: Painting;
  reactions: Reactions;
  onReactionsChange: (update: (r: Reactions) => Reactions) => void;
  myLists: PaintingList[];
  onToggleList: (listId: string) => void;
  onCreateList: (name: string) => void;
  barRef: Ref<HTMLDivElement>;
}

const today = () => new Date().toISOString().slice(0, 10);

export default function ActionBar({
  painting,
  reactions,
  onReactionsChange: update,
  myLists,
  onToggleList,
  onCreateList,
  barRef,
}: ActionBarProps) {
  const { artist } = painting;
  const [seenOpen, setSeenOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [newList, setNewList] = useState("");
  const inLists = myLists.filter((l) => l.paintingIds.includes(painting.id)).length;

  function toggleSeen() {
    if (reactions.seen) {
      update((r) => ({ ...r, seen: false, seenHow: null, seenOn: "" }));
      setSeenOpen(false);
    } else {
      // Seeing a painting takes it off the watchlist.
      update((r) => ({ ...r, seen: true, watchlist: false, seenOn: r.seenOn || today() }));
      setSeenOpen(true);
    }
  }

  function createList(event: FormEvent) {
    event.preventDefault();
    const name = newList.trim();
    if (!name) return;
    onCreateList(name);
    setNewList("");
  }

  return (
    <div ref={barRef} className={styles.actionBar}>
      <div className={`container ${styles.actionBarInner}`}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>{painting.name}</h1>
          <p className={styles.byline}>
            <Link to={artistPath(artist.id)} className={`${styles.link} ${styles.artistName}`}>
              {artist.fullName}
            </Link>
            {painting.style && (
              <>
                {" · "}
                <Link to={stylePath(painting.style)} className={styles.link}>
                  {painting.style}
                </Link>
              </>
            )}
            {painting.subject && (
              <>
                {" · "}
                <Link to={subjectPath(painting.subject)} className={styles.link}>
                  {painting.subject}
                </Link>
              </>
            )}
          </p>
        </div>

        <div className={styles.actions}>
          <div className={styles.anchor}>
            <button type="button" className={styles.toggle} aria-pressed={reactions.seen} onClick={toggleSeen}>
              <Icon name="eye" size={18} />
              Seen
            </button>
            <Popover open={seenOpen} onClose={() => setSeenOpen(false)} label="How you saw it">
              <p className={styles.popTitle}>How did you see it?</p>
              <div className={styles.segmented} role="radiogroup" aria-label="How you saw it">
                {(
                  [
                    ["in-person", "In person"],
                    ["online", "Online"],
                  ] as const
                ).map(([how, text]) => (
                  <button
                    key={how}
                    type="button"
                    role="radio"
                    aria-checked={reactions.seenHow === how}
                    onClick={() => update((r) => ({ ...r, seenHow: r.seenHow === how ? null : how }))}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <label className={styles.field} htmlFor="seen-on">
                <span>When</span>
                <input
                  id="seen-on"
                  type="date"
                  value={reactions.seenOn}
                  max={today()}
                  onChange={(e) => update((r) => ({ ...r, seenOn: e.target.value }))}
                />
              </label>
              <button type="button" className={styles.popDone} onClick={() => setSeenOpen(false)}>
                Done
              </button>
            </Popover>
          </div>

          <button
            type="button"
            className={styles.toggle}
            aria-pressed={reactions.watchlist}
            onClick={() => update((r) => ({ ...r, watchlist: !r.watchlist }))}
          >
            <Icon name="bookmark" size={18} />
            Watchlist
          </button>

          <div className={styles.anchor}>
            <button
              type="button"
              className={styles.toggle}
              aria-pressed={inLists > 0}
              aria-expanded={listsOpen}
              onClick={() => setListsOpen((o) => !o)}
            >
              <Icon name="list" size={18} />
              {inLists > 0 ? `In ${inLists} ${inLists === 1 ? "list" : "lists"}` : "Add to list"}
            </button>
            <Popover open={listsOpen} onClose={() => setListsOpen(false)} label="Your lists" align="end">
              <p className={styles.popTitle}>Your lists</p>
              <ul className={styles.listChoices}>
                {myLists.map((list) => {
                  const checked = list.paintingIds.includes(painting.id);
                  return (
                    <li key={list.id}>
                      <button
                        type="button"
                        aria-pressed={checked}
                        onClick={() => onToggleList(list.id)}
                      >
                        <span className={styles.check}>{checked && <Icon name="check" size={14} />}</span>
                        <span className={styles.listName}>{list.name}</span>
                        <span className={styles.listCount}>{list.paintingIds.length}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <form className={styles.newList} onSubmit={createList}>
                <label htmlFor="new-list" className="visually-hidden">
                  New list name
                </label>
                <input
                  id="new-list"
                  type="text"
                  placeholder="New list…"
                  value={newList}
                  onChange={(e) => setNewList(e.target.value)}
                />
                <button type="submit" aria-label="Create list" disabled={!newList.trim()}>
                  <Icon name="plus" size={16} />
                </button>
              </form>
            </Popover>
          </div>

          <span className={styles.divider} aria-hidden="true" />
          <StarRating value={reactions.rating} onChange={(rating) => update((r) => ({ ...r, rating }))} />
        </div>
      </div>
    </div>
  );
}
