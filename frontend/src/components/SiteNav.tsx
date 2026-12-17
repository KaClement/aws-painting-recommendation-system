import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { memberPath, siteSections } from "../links";
import { promptSignIn, signIn, signOut, useAuth } from "../services/auth";
import Avatar from "./Avatar";
import Icon from "./Icon";
import Logo from "./Logo";
import Popover from "./Popover";
import styles from "./SiteNav.module.css";

/** Site header: logo, main sections, and the account (Sign in or the member). */
export default function SiteNav({ className = "" }: { className?: string }) {
  const { status, member, providers, promptOpen: signInOpen } = useAuth();
  const signInRef = useRef<HTMLDivElement>(null);
  const setSignInOpen = (open: boolean) => promptSignIn(open);
  const [menuOpen, setMenuOpen] = useState(false);

  // A member action can open this from anywhere on the page, where the header may be
  // off screen: bring it back and put focus on the first choice.
  useEffect(() => {
    if (!signInOpen) return;
    signInRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    signInRef.current?.querySelector<HTMLElement>("[role=dialog] button")?.focus({ preventScroll: true });
  }, [signInOpen]);

  const sectionLinks = siteSections.map((s) => (
    <NavLink
      key={s.path}
      to={s.path}
      className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ""}`}
      onClick={() => setMenuOpen(false)}
    >
      {s.label}
    </NavLink>
  ));

  return (
    <nav className={`${styles.nav} ${className}`} aria-label="Main">
      <Logo />

      <div className={styles.links}>{sectionLinks}</div>
      <span className={styles.spacer} />

      {/* Phones: the sections move into a menu. */}
      <div className={`${styles.anchor} ${styles.menu}`}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <Icon name="menu" />
        </button>
        <Popover open={menuOpen} onClose={() => setMenuOpen(false)} label="Sections" align="end">
          <div className={styles.menuLinks}>{sectionLinks}</div>
        </Popover>
      </div>

      {member ? (
        <div className={styles.member}>
          <Link to={member.handle ? memberPath(member.handle) : "/profile"} className={styles.profileLink}>
            {member.avatarUrl ? (
              <img src={member.avatarUrl} alt="" width={30} height={30} className={styles.picture} referrerPolicy="no-referrer" />
            ) : (
              <Avatar handle={member.name} color="#6b5b8a" size={30} />
            )}
            <span className={styles.handle}>{member.name}</span>
          </Link>
          <button type="button" className={styles.signOut} onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      ) : status === "ready" ? (
        <div ref={signInRef} className={styles.anchor}>
          <button
            type="button"
            className={styles.signIn}
            aria-expanded={signInOpen}
            onClick={() => setSignInOpen(!signInOpen)}
          >
            Sign in
          </button>
          <Popover open={signInOpen} onClose={() => setSignInOpen(false)} label="Sign in" align="end">
            {providers.length === 0 && <p className={styles.unavailable}>Sign-in isn’t set up on this site yet.</p>}
            {providers.map((p, i) => (
              <button
                key={p}
                type="button"
                className={i === 0 ? styles.provider : styles.providerAlt}
                onClick={() => signIn(p)}
              >
                Continue with {p === "google" ? "Google" : "GitHub"}
              </button>
            ))}
          </Popover>
        </div>
      ) : null}
    </nav>
  );
}
