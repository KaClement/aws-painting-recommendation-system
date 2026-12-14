import { Link } from "react-router-dom";
import type { Painting } from "../types";
import PaintingImage from "./PaintingImage";
import styles from "./PaintingTile.module.css";

export default function PaintingTile({ painting }: { painting: Painting }) {
  return (
    <Link to={`/paintings/${painting.id}`} className={styles.tile}>
      <PaintingImage painting={painting} fit="cover" className={styles.image} decorative />
      <span className={styles.name}>{painting.name}</span>
      <span className={styles.artist}>{painting.artist.fullName}</span>
    </Link>
  );
}
