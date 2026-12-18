import { useEffect, useRef, type ReactNode } from "react";
import styles from "./AdRails.module.css";

/**
 * Every page sits between a left and a right ad slot, shown only on wide
 * screens. A page marks its central element with `data-ad-anchor`, and both
 * slots start level with that element's top; a page without one keeps the
 * slots level with the site header.
 */
export default function AdRails({ children }: { children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = frameRef.current;
    const page = pageRef.current;
    if (!frame || !page) return;

    const align = () => {
      const anchor = page.querySelector("[data-ad-anchor]");
      if (anchor) {
        const top = anchor.getBoundingClientRect().top - frame.getBoundingClientRect().top;
        frame.style.setProperty("--ad-top", `${Math.round(top)}px`);
      } else {
        frame.style.removeProperty("--ad-top");
      }
    };

    // The anchor moves when the route or its data changes (mutations) and when
    // fonts, images or the window width change the height above it (resize).
    let pending = 0;
    const schedule = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(align);
    };
    const mutations = new MutationObserver(schedule);
    mutations.observe(page, { childList: true, subtree: true });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(page);
    align();
    return () => {
      cancelAnimationFrame(pending);
      mutations.disconnect();
      sizes.disconnect();
    };
  }, []);

  return (
    <div ref={frameRef} className={styles.frame}>
      <AdSlot />
      <div ref={pageRef} className={styles.page}>
        {children}
      </div>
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
