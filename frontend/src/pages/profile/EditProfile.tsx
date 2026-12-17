import { useEffect, useRef, useState, type FormEvent } from "react";
import Avatar from "../../components/Avatar";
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
    if (error.status === 409) return "That handle is taken. Pick another.";
    if (error.status === 422) return "A value was refused. Check the handle (3 to 30 lowercase letters, digits, - or _) and the website (http or https).";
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
  const [location, setLocation] = useState(p.location);
  const [website, setWebsite] = useState(p.website);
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
  const nameOf = (id: string) => seen?.find((s) => s.painting.id === id)?.painting.name ?? p.favourites.find((f) => f.id === id)?.name ?? id;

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
      await saveProfile({ displayName: name, handle, bio, location, website });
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

      <label className={styles.field}>
        <span className={styles.label}>Location</span>
        <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={100} />
      </label>

      <label className={styles.field}>
        <span className={styles.label}>Website</span>
        <input value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} placeholder="https://" inputMode="url" />
      </label>

      <fieldset className={styles.field}>
        <legend className={styles.label}>Favourite paintings</legend>
        <span className={styles.hint}>Up to four, from paintings you have seen.</span>
        {seen === null ? (
          <span className={styles.hint}>Loading the paintings you have seen…</span>
        ) : (
          <div className={styles.slots}>
            {favourites.map((id, slot) => (
              <select key={slot} aria-label={`Favourite ${slot + 1}`} value={id} onChange={(e) => pick(slot, e.target.value)}>
                <option value="">Empty</option>
                {seen.map((s) => {
                  const taken = favourites.includes(s.painting.id) && s.painting.id !== id;
                  return (
                    <option key={s.painting.id} value={s.painting.id} disabled={taken}>
                      {s.painting.name}
                    </option>
                  );
                })}
              </select>
            ))}
          </div>
        )}
      </fieldset>

      <label className={styles.field}>
        <span className={styles.label}>Banner</span>
        <select value={banner} onChange={(e) => setBanner(e.target.value)} disabled={chosen.length === 0}>
          <option value="">None</option>
          {chosen.map((id) => (
            <option key={id} value={id}>
              {nameOf(id)}
            </option>
          ))}
        </select>
        <span className={styles.hint}>One of your favourites, shown behind your name.</span>
      </label>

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
