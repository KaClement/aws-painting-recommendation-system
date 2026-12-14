import { Link } from "react-router-dom";
import { APP_NAME } from "../config";
import styles from "./Logo.module.css";

// Plaque wordmark with an eye sitting on the top edge of the frame.
// The eye's backing must match the surface behind the logo: set --logo-bg there.
export default function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`${styles.logo} ${className}`} aria-label={`${APP_NAME}, home`}>
      <svg className={styles.eye} viewBox="0 0 30 18" fill="none" aria-hidden="true">
        <path
          className={styles.lid}
          d="M1.5 9C5.5 3.5 10 1 15 1s9.5 2.5 13.5 8C24.5 14.5 20 17 15 17S5.5 14.5 1.5 9Z"
          strokeWidth="1.6"
        />
        <circle className={styles.iris} cx="15" cy="9" r="4.6" />
        <circle className={styles.glint} cx="16.6" cy="7.4" r="1.3" />
      </svg>
      <span className={styles.word}>{APP_NAME}</span>
    </Link>
  );
}
