import { useEffect, useRef, useState, type FormEvent } from "react";
import Avatar from "../../components/Avatar";
import PaintingImage from "../../components/PaintingImage";
import { ApiError } from "../../services/api";
import { updateMember } from "../../services/auth";
import { friendOf } from "../../services/member";
import {
  getShelf,
  removePicture,
  saveBanner,
  saveFavourites,
  saveProfile,
  uploadPicture,
  type ApiMe,
  type Profile,
  type ShelfItem,
} from "../../services/profile";
import { memberPath } from "../../links";
import { useNavigate } from "react-router-dom";
import styles from "../ProfilePage.module.css";

const BIO_MAX = 300;
const SLOTS = 4;

interface Props {
  profile: Profile;
  onClose: () => void;
  onSaved: () => void;
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.detail) return error.detail;
    if (error.status === 422) return "A value was refused. The handle is 3 to 30 lowercase letters, digits, - or _.";
    if (error.status === 413) return "That picture is over 2 MB.";
    if (error.status === 415) return "Pick a PNG, JPEG or WebP picture.";
  }
  return "Couldn’t save. Try again.";
}

/** The owner's form: replaces the header and tabs until saved or cancelled. */
export default function EditProfile({ profile: p, onClose, onSaved }: Props) {
  const navigate = useNavigate();
  const [name, setName] = useState(p.name);
  const [handle, setHandle] = useState(p.handle);
  const [bio, setBio] = useState(p.bio);
  const [slot, setSlot] = useState<number | null>(null);
  const [favourites, setFavourites] = useState<string[]>(() => Array.from({ length: SLOTS }, (_, i) => p.favourites[i]?.id ?? ""));
  const [banner, setBanner] = useState(p.bannerPaintingId ?? "");
  const [picture, setPicture] = useState<{ url: string | null }>({ url: p.avatarUrl });
  const [seen, setSeen] = useState<ShelfItem[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getShelf(p.handle, "seen")
      .then(setSeen)
      .catch(() => setSeen([]));
  }, [p.handle]);

  const chosen = favourites.filter(Boolean);
  const paintingOf = (id: string) => seen?.find((s) => s.painting.id === id)?.painting ?? p.favourites.find((f) => f.id === id);

  function pick(slot: number, id: string) {
    const next = favourites.map((f, i) => (i === slot ? id : f));
    setFavourites(next);
    if (!next.includes(banner)) setBanner("");
  }

  async function changePicture(action: () => Promise<ApiMe>) {
    setError("");
    try {
      const me = await action();
      setPicture({ url: me.avatarUrl });
      updateMember(me);
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await saveProfile({ displayName: name, handle, bio });
      await saveFavourites(chosen);
      const me = await saveBanner(banner || null);
      updateMember(me);
      if (me.handle && me.handle !== p.handle) navigate(memberPath(me.handle), { replace: true });
      onSaved();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} aria-labelledby="edit-heading">
      <h1 id="edit-heading" className={styles.name}>
        Edit profile
      </h1>

      <div className={styles.field}>
        <span className={styles.label}>Picture</span>
        <div className={styles.pictureRow}>
          {picture.url ? (
            <img src={picture.url} alt="" width={64} height={64} className={styles.picture} referrerPolicy="no-referrer" />
          ) : (
            <Avatar handle={name || p.handle} color={friendOf(p.handle).avatarColor} size={64} />
          )}
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="visually-hidden"
            aria-label="Upload a picture"
            onChange={(e) => {
              const chosenFile = e.target.files?.[0];
              if (chosenFile) void changePicture(() => uploadPicture(chosenFile));
              e.target.value = "";
            }}
          />
          <button type="button" className={styles.secondary} onClick={() => file.current?.click()}>
            Upload a picture
          </button>
          <button type="button" className={styles.secondary} onClick={() => void changePicture(removePicture)}>
            Use my Google or GitHub picture
          </button>
        </div>
        <span className={styles.hint}>PNG, JPEG or WebP, up to 2 MB.</span>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>Display name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
      </label>

      <label className={styles.field}>
        <span className={styles.label}>Handle</span>
        <input
          value={handle}
          onChange={(e) => setHandle(e.target.value.toLowerCase())}
          minLength={3}
          maxLength={30}
          pattern="[a-z0-9_\-]{3,30}"
          required
        />
        <span className={styles.hint}>Your address: /members/{handle || "…"}. Lowercase letters, digits, - and _.</span>
      </label>

      <label className={styles.field}>
        <span className={styles.label}>Bio</span>
        <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={BIO_MAX} rows={4} />
        <span className={styles.hint}>
          {bio.length} / {BIO_MAX}
        </span>
      </label>

      <fieldset className={styles.field}>
        <legend className={styles.label}>Favourite paintings</legend>
        <span className={styles.hint}>Pick a slot, then a painting you have seen.</span>
        <ul className={styles.slots}>
          {favourites.map((id, i) => {
            const painting = paintingOf(id);
            return (
              <li key={i} className={styles.slot}>
                <button
                  type="button"
                  className={styles.slotButton}
                  aria-pressed={slot === i}
                  aria-label={painting ? `Favourite ${i + 1}: ${painting.name}. Change it` : `Favourite ${i + 1}: empty. Pick a painting`}
                  onClick={() => setSlot(slot === i ? null : i)}
                >
                  {painting ? <PaintingImage painting={painting} fit="cover" className={styles.slotImage} decorative /> : <span aria-hidden="true">+</span>}
                </button>
                {painting && (
                  <button type="button" className={styles.slotClear} aria-label={`Remove ${painting.name} from favourites`} onClick={() => pick(i, "")}>
                    ×
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {slot !== null &&
          (seen === null ? (
            <span className={styles.hint}>Loading the paintings you have seen…</span>
          ) : seen.length === 0 ? (
            <span className={styles.hint}>Mark a painting as seen first: favourites come from those.</span>
          ) : (
            <ul className={styles.grid} aria-label={`Paintings you have seen, for favourite ${slot + 1}`}>
              {seen.map((s) => (
                <li key={s.painting.id}>
                  <button
                    type="button"
                    className={styles.gridButton}
                    disabled={favourites.includes(s.painting.id)}
                    onClick={() => {
                      pick(slot, s.painting.id);
                      setSlot(null);
                    }}
                  >
                    <PaintingImage painting={s.painting} fit="cover" className={styles.slotImage} decorative />
                    <span>{s.painting.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </fieldset>

      <fieldset className={styles.field}>
        <legend className={styles.label}>Banner</legend>
        <span className={styles.hint}>One of your favourites, shown behind your name.</span>
        <ul className={styles.slots}>
          <li>
            <button
              type="button"
              className={`${styles.slotButton} ${styles.noneChoice}`}
              aria-pressed={banner === ""}
              onClick={() => setBanner("")}
            >
              None
            </button>
          </li>
          {chosen.map((id) => {
            const painting = paintingOf(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  className={styles.slotButton}
                  aria-pressed={banner === id}
                  aria-label={`Banner: ${painting?.name ?? id}`}
                  onClick={() => setBanner(id)}
                >
                  {painting && <PaintingImage painting={painting} fit="cover" className={styles.slotImage} decorative />}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
