import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { artistPath } from "../links";
import type { Painting } from "../types";
import PaintingImage from "./PaintingImage";
import styles from "./PaintingTile.module.css";

/** Image and name open the painting; the artist's name below opens the artist's page.
 *  `caption` replaces that name, e.g. with the year on the artist's own page. */
export default function PaintingTile({ painting, caption }: { painting: Painting; caption?: ReactNode }) {
  const { artist } = painting;
  return (
    <div className={styles.tile}>
      <Link to={`/paintings/${painting.id}`} className={styles.painting}>
        <PaintingImage painting={painting} fit="cover" className={styles.image} decorative />
        <span className={styles.name}>{painting.name}</span>
      </Link>
      {caption !== undefined ? (
        <span className={styles.caption}>{caption}</span>
      ) : artist.id ? (
        <Link to={artistPath(artist.id)} className={`${styles.caption} ${styles.artist}`}>
          {artist.fullName}
        </Link>
      ) : (
        <span className={styles.caption}>{artist.fullName}</span>
      )}
    </div>
  );
}
