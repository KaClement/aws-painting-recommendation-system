import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Icon, { type IconName } from "../components/Icon";
import PaintingImage from "../components/PaintingImage";
import { signIn, useAuth } from "../services/auth";
import {
  getCatalogueStats,
  getLandingCollage,
} from "../services/paintings";
import type { CatalogueStats, Painting } from "../types";
import { APP_NAME } from "../config";
import Logo from "../components/Logo";
import styles from "./LandingPage.module.css";

const features: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "eye",
    title: "Log what you’ve seen",
    text: "Your diary of paintings, marked in person or online, with the museum and the date.",
  },
  {
    icon: "star",
    title: "Rate, review, make lists",
    text: "Stars in half steps, a few words, and lists of paintings to keep or share.",
  },
  {
    icon: "pin",
    title: "Find where it hangs",
    text: "Every painting links to its museum, with address and opening hours.",
  },
];

// Collage columns: [painting index, aspect-ratio]. Offsets make it feel hung, not gridded.
const collageColumns: { offset: number; tiles: [number, string][] }[] = [
  { offset: 40, tiles: [[0, "3 / 4"], [4, "1 / 1"]] },
  { offset: 0, tiles: [[1, "2 / 3"], [2, "4 / 3"]] },
  { offset: 80, tiles: [[3, "1 / 1"], [5, "3 / 4"]] },
];

const numberFormat = new Intl.NumberFormat("en-US");

export default function LandingPage() {
  const [collage, setCollage] = useState<Painting[]>([]);
  const [stats, setStats] = useState<CatalogueStats | null>(null);
  const { member, providers } = useAuth();
  const [params] = useSearchParams();
  const signInFailed = params.get("signin") === "failed";

  useEffect(() => {
    // The page is usable without them: on failure the collage and numbers stay empty.
    getLandingCollage().then(setCollage).catch(() => {});
    getCatalogueStats().then(setStats).catch(() => {});
  }, []);

  return (
    <div className={styles.page}>
      {/* Header, hero and features always fill the first screen, so the
          numbers below are never visible before scrolling. */}
      <div className={styles.firstScreen}>
        <header>
          <nav className={`container ${styles.nav}`} aria-label="Main">
            <Logo />
            <span className={styles.spacer} />
            <Link to="/paintings" className={styles.navLink}>
              Explore<span className={styles.navLinkLong}>&nbsp;paintings</span>
            </Link>
            {!member && providers.length > 0 && (
              <button
                type="button"
                className={styles.signInSmall}
                onClick={() => document.getElementById("auth-buttons")?.querySelector("button")?.focus()}
              >
                Sign in
              </button>
            )}
          </nav>
        </header>

        <main className={`container ${styles.top}`}>
          <section className={styles.hero} aria-labelledby="hero-title">
            <div className={styles.heroText}>
              <h1 id="hero-title" className={styles.headline}>
                Keep track of every painting you love.
              </h1>
              <p className={styles.lede}>
                Log what you’ve seen, in person or online. Rate it, review it, make lists, and find
                out where to see the next one.
              </p>
              {signInFailed && (
                <p role="alert" className={styles.signInFailed}>
                  Sign-in didn’t work. Try again, or use the other provider.
                </p>
              )}
              <div id="auth-buttons" className={styles.authButtons}>
                {!member &&
                  providers.map((p, i) => (
                    <button
                      key={p}
                      type="button"
                      className={i === 0 ? styles.primaryAuth : styles.secondaryAuth}
                      onClick={() => signIn(p, "/paintings")}
                    >
                      Continue with {p === "google" ? "Google" : "GitHub"}
                    </button>
                  ))}
                <Link to="/paintings" className={styles.guestLink}>
                  {member ? "Explore paintings" : "Continue without an account"}
                </Link>
              </div>
            </div>

            <div className={styles.collage} aria-hidden="true">
              {collage.length > 0 &&
                collageColumns.map((column, c) => (
                  <div key={c} className={styles.collageColumn} style={{ paddingTop: column.offset }}>
                    {column.tiles.map(([index, ratio]) => {
                      const painting = collage[index];
                      if (!painting) return null;
                      return (
                        <div key={painting.id} style={{ aspectRatio: ratio }}>
                          <PaintingImage painting={painting} decorative className={styles.collageTile} />
                        </div>
                      );
                    })}
                  </div>
                ))}
            </div>
          </section>

          <section className={styles.features} aria-label="What you can do">
            {features.map((f) => (
              <article key={f.title} className={styles.feature}>
                <span className={styles.featureIcon}>
                  <Icon name={f.icon} size={28} />
                </span>
                <h2 className={styles.featureTitle}>{f.title}</h2>
                <p className={styles.featureText}>{f.text}</p>
              </article>
            ))}
          </section>
        </main>
      </div>

      <div className={`container ${styles.rest}`}>
        {stats && (
          <section className={styles.stats} aria-label="In the catalogue">
            <Stat value={stats.paintings} one="painting" many="paintings" />
            <Stat value={stats.artists} one="artist" many="artists" />
            <Stat value={stats.museums} one="museum" many="museums" />
          </section>
        )}

        <footer className={styles.footer}>
          <span className={styles.footerName}>{APP_NAME}</span>
          <nav className={styles.footerLinks} aria-label="Footer">
            <Link to="/paintings">Paintings</Link>
            <a href="https://www.wikidata.org">Data: Wikidata (CC0)</a>
            <a href="https://commons.wikimedia.org">Images: Wikimedia Commons</a>
            <a href="#">Privacy</a>
            <a href="#">Contact</a>
          </nav>
        </footer>
      </div>
    </div>
  );
}

function Stat({ value, one, many }: { value: number; one: string; many: string }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>{numberFormat.format(value)}</span>
      <span className={styles.statLabel}>{value === 1 ? one : many}</span>
    </div>
  );
}
