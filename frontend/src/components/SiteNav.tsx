import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { memberPath, siteSections } from "../links";
import { getCurrentUser, signIn } from "../services/auth";
import Avatar from "./Avatar";
import Icon from "./Icon";
import Logo from "./Logo";
import Popover from "./Popover";
import styles from "./SiteNav.module.css";

/** Site header: logo, main sections, and the account (Sign in or the member). */
export default function SiteNav({ className = "" }: { className?: string }) {
  const user = getCurrentUser();
  const [signInOpen, setSignInOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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

      {user ? (
        <Link to={memberPath(user.handle)} className={styles.member}>
          <Avatar handle={user.handle} color={user.avatarColor} size={30} />
          <span className={styles.handle}>{user.handle}</span>
        </Link>
      ) : (
        <div className={styles.anchor}>
          <button
            type="button"
            className={styles.signIn}
            aria-expanded={signInOpen}
            onClick={() => setSignInOpen((o) => !o)}
          >
            Sign in
          </button>
          <Popover open={signInOpen} onClose={() => setSignInOpen(false)} label="Sign in" align="end">
            <button type="button" className={styles.provider} onClick={() => signIn("google")}>
              Continue with Google
            </button>
            <button type="button" className={styles.providerAlt} onClick={() => signIn("github")}>
              Continue with GitHub
            </button>
          </Popover>
        </div>
      )}
    </nav>
  );
}
