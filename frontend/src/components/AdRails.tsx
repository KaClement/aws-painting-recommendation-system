import type { ReactNode } from "react";
import styles from "./AdRails.module.css";

/**
 * Every page sits between a left and a right ad slot. The slots are empty
 * placeholders, hidden from screen readers, and show only on wide screens.
 */
export default function AdRails({ children }: { children: ReactNode }) {
  return (
    <div className={styles.frame}>
      <AdSlot />
      <div className={styles.page}>{children}</div>
      <AdSlot />
    </div>
  );
}

function AdSlot() {
  return (
    <aside className={styles.slot} aria-hidden="true">
      Ad
    </aside>
  );
}
