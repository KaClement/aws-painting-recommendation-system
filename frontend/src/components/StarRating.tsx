import { useState, type KeyboardEvent } from "react";
import styles from "./StarRating.module.css";

const STAR_PATH = "M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z";

/** 4.5 → "4½", 0.5 → "½". */
export function formatRating(value: number): string {
  const whole = Math.floor(value);
  const half = value - whole >= 0.5 ? "½" : "";
  return whole === 0 ? half || "0" : `${whole}${half}`;
}

/** Five stars filled to `value` (half steps). Purely visual. */
export function StarRow({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className={styles.row} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.min(1, Math.max(0, value - i));
        return (
          <span key={i} className={styles.star} style={{ width: size, height: size }}>
            <svg viewBox="0 0 24 24" width={size} height={size} className={styles.off}>
              <path d={STAR_PATH} />
            </svg>
            <span className={styles.fill} style={{ width: `${fill * 100}%` }}>
              <svg viewBox="0 0 24 24" width={size} height={size} className={styles.on}>
                <path d={STAR_PATH} />
              </svg>
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Read-only stars, e.g. inside a review. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className={styles.readonly} role="img" aria-label={`${value} out of 5 stars`}>
      <StarRow value={value} size={size} />
    </span>
  );
}

interface StarRatingProps {
  value: number;
  onChange: (value: number) => void;
  label?: string;
  size?: number;
}

/**
 * Interactive 0–5 rating in half steps. Click the left half of a star for a
 * half; click the current value again to clear. Keyboard: arrows move by ½,
 * Home/Delete clear, End sets 5.
 */
export default function StarRating({ value, onChange, label = "Your rating", size = 22 }: StarRatingProps) {
  const [hover, setHover] = useState<number | null>(null);

  function valueAt(event: { clientX: number; currentTarget: HTMLElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    return Math.max(0.5, Math.ceil(x * 10) / 2);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(5, value + 0.5);
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, value - 0.5);
    if (event.key === "Home" || event.key === "Delete" || event.key === "Backspace") next = 0;
    if (event.key === "End") next = 5;
    if (next === null) return;
    event.preventDefault();
    onChange(next);
  }

  return (
    <div
      className={styles.slider}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={value}
      aria-valuetext={value ? `${value} out of 5 stars` : "Not rated"}
      data-preview={hover !== null || undefined}
      onPointerMove={(e) => setHover(valueAt(e))}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        const v = valueAt(e);
        onChange(v === value ? 0 : v);
      }}
      onKeyDown={handleKey}
    >
      <StarRow value={hover ?? value} size={size} />
    </div>
  );
}
