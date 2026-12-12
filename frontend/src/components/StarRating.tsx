import { useRef, type KeyboardEvent } from "react";
import styles from "./StarRating.module.css";

const STARS = [1, 2, 3, 4, 5];

interface StarRatingProps {
  value: number;
  onChange: (value: number) => void;
  label?: string;
}

/**
 * Interactive 1–5 rating as a radio group: click a star to set it, click the
 * current star again to clear; arrow keys move between stars.
 */
export default function StarRating({ value, onChange, label = "Your rating" }: StarRatingProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusIndex = value > 0 ? value - 1 : 0;

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, star: number) {
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(5, star + 1);
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(1, star - 1);
    if (event.key === "Home") next = 1;
    if (event.key === "End") next = 5;
    if (next === null) return;
    event.preventDefault();
    onChange(next);
    refs.current[next - 1]?.focus();
  }

  return (
    <div className={styles.group} role="radiogroup" aria-label={label}>
      {STARS.map((star, i) => (
        <button
          key={star}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} of 5`}
          tabIndex={i === focusIndex ? 0 : -1}
          className={`${styles.star} ${star <= value ? styles.on : ""}`}
          onClick={() => onChange(star === value ? 0 : star)}
          onKeyDown={(e) => handleKey(e, star)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

/** Read-only stars, e.g. inside a review. Supports half stars. */
export function Stars({ value }: { value: number }) {
  const full = Math.floor(value);
  const half = value - full >= 0.5;
  return (
    <span className={styles.readonly} aria-label={`${value} out of 5 stars`} role="img">
      {"★".repeat(full)}
      {half ? "½" : ""}
    </span>
  );
}
