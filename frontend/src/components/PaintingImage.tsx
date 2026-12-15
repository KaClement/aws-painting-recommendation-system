import type { Painting } from "../types";
import styles from "./PaintingImage.module.css";

interface PaintingImageProps {
  painting: Painting;
  /** "contain" shows the whole painting (detail page); "cover" fills a tile. */
  fit?: "contain" | "cover";
  className?: string;
  /** Decorative tiles (e.g. a collage) are hidden from screen readers. */
  decorative?: boolean;
}

export default function PaintingImage({
  painting,
  fit = "cover",
  className = "",
  decorative = false,
}: PaintingImageProps) {
  const alt = `${painting.name} by ${painting.artist.fullName}`;
  const classes = `${styles.frame} ${className}`;

  if (painting.imageUrl) {
    return (
      <div className={classes} style={{ background: painting.tint }}>
        <img
          className={styles.img}
          style={{ objectFit: fit }}
          src={painting.imageUrl}
          alt={decorative ? "" : alt}
          loading="lazy"
        />
      </div>
    );
  }

  // No local copy of the image (not downloaded yet): a tinted placeholder.
  return (
    <div
      className={`${classes} ${styles.placeholder}`}
      style={{ background: painting.tint }}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : alt}
      aria-hidden={decorative || undefined}
    />
  );
}
