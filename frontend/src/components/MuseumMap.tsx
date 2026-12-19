import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { museumPath } from "../links";
import type { MapMuseum } from "../services/museums";
import styles from "./MuseumMap.module.css";

/** Every museum at one point (a museum and its sub-collections share Wikidata's coordinates). */
interface Spot {
  key: string;
  lat: number;
  lon: number;
  museums: MapMuseum[];
  count: number;
}

interface MuseumMapProps {
  museums: MapMuseum[];
  /** Museum page: this museum is the gold pin the map is centred on, the others are grey dots. */
  focusId?: string;
  /** The museum whose card is open; the map opens it when this changes from outside. */
  selectedId?: string;
  /** A row of the list is hovered: its pin lights up. */
  hoverId?: string;
  /** A pin was pressed (or one museum picked from a shared point). */
  onSelect?: (id: string | undefined) => void;
  className?: string;
  label: string;
}

const OSM_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
// Zoom of a museum page's map: the museum's own neighbourhood.
const FOCUS_ZOOM = 12;
const PHONE = "(max-width: 640px)";

function spotsOf(museums: MapMuseum[]): Spot[] {
  const byPoint = new Map<string, Spot>();
  for (const m of museums) {
    const key = `${m.lat.toFixed(4)},${m.lon.toFixed(4)}`;
    const spot = byPoint.get(key) ?? { key, lat: m.lat, lon: m.lon, museums: [], count: 0 };
    spot.museums.push(m);
    spot.count += m.paintingCount;
    byPoint.set(key, spot);
  }
  return [...byPoint.values()];
}

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

function pinIcon(count: number, state: { hover: boolean; open: boolean; focus: boolean; grey: boolean }) {
  const cls = cx(styles.pin, state.grey && styles.grey, state.focus && styles.focus, (state.hover || state.open) && styles.lit);
  const size = state.grey ? 14 : 32;
  return L.divIcon({
    className: styles.pinWrap,
    html: `<span class="${cls}">${state.grey ? "" : count}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Leaflet on OpenStreetMap's tiles, recoloured to Videre's tokens in the style sheet. */
export default function MuseumMap({ museums, focusId, selectedId, hoverId, onSelect, className, label }: MuseumMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const layer = useRef<L.LayerGroup>();
  const markers = useRef(new Map<string, L.Marker>());
  const popup = useRef<L.Popup>();
  const [popupNode] = useState(() => document.createElement("div"));
  const [open, setOpen] = useState<{ spot: Spot; museum?: MapMuseum }>();
  const [hint, setHint] = useState<string>();
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  const spots = useMemo(() => spotsOf(museums), [museums]);
  const focusKey = spots.find((s) => s.museums.some((m) => m.id === focusId))?.key;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const change = () => setPhone(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  // The map itself. Scrolling and dragging with one finger must keep scrolling the page, so
  // the wheel zooms only with Ctrl or Cmd held, and a touch screen needs two fingers to move.
  useEffect(() => {
    const el = box.current!;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const m = L.map(el, { scrollWheelZoom: false, dragging: !touch, zoomSnap: 0.5, minZoom: 2, worldCopyJump: true, maxBounds: [[-85, -Infinity], [85, Infinity]], maxBoundsViscosity: 1 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: OSM_ATTRIBUTION, maxZoom: 19 }).addTo(m);
    m.setView([30, 10], 2);
    map.current = m;

    let hintTimer: number | undefined;
    const showHint = (text: string) => {
      setHint(text);
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => setHint(undefined), 1400);
    };
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return showHint(/Mac/.test(navigator.platform) ? "Use ⌘ + scroll to zoom the map" : "Use Ctrl + scroll to zoom the map");
      e.preventDefault();
      const step = Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 40);
      m.setZoomAround(m.mouseEventToContainerPoint(e), m.getZoom() - step);
    };
    const onTouchMove = (e: TouchEvent) => e.touches.length === 1 && showHint("Use two fingers to move the map");
    el.addEventListener("wheel", onWheel, { passive: false });
    if (touch) el.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      window.clearTimeout(hintTimer);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onTouchMove);
      m.remove();
      map.current = undefined;
    };
  }, []);

  // The pins. The index clusters them, adding up the counts; a museum page draws plain dots.
  useEffect(() => {
    const m = map.current!;
    layer.current?.remove();
    markers.current.clear();
    const group: L.LayerGroup = focusId
      ? L.layerGroup()
      : L.markerClusterGroup({
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: false,
          maxClusterRadius: 45,
          iconCreateFunction: (c) => {
            const total = c.getAllChildMarkers().reduce((n, mk) => n + (mk.options as { count?: number }).count!, 0);
            return L.divIcon({
              className: styles.pinWrap,
              html: `<span class="${styles.pin} ${styles.cluster}">${total}</span>`,
              iconSize: [40, 40],
              iconAnchor: [20, 20],
            });
          },
        });
    for (const spot of spots) {
      const grey = !!focusId && spot.key !== focusKey;
      const marker = L.marker([spot.lat, spot.lon], {
        icon: pinIcon(spot.count, { hover: false, open: false, focus: spot.key === focusKey, grey }),
        zIndexOffset: grey ? 0 : 1000,
        keyboard: true,
        // Read back by the cluster's icon.
        ...({ count: spot.count } as object),
      });
      const names = document.createElement("span");
      names.textContent = spot.museums.map((x) => x.name).join(" · ");
      marker.bindTooltip(names, { direction: "top", offset: [0, -14] });
      marker.on("click", () => {
        setOpen({ spot, museum: spot.museums.length === 1 ? spot.museums[0] : undefined });
        if (spot.museums.length === 1) onSelectRef.current?.(spot.museums[0].id);
      });
      markers.current.set(spot.key, marker);
      group.addLayer(marker);
    }
    group.addTo(m);
    layer.current = group;
    if (focusId) {
      const here = spots.find((s) => s.key === focusKey);
      if (here) m.setView([here.lat, here.lon], FOCUS_ZOOM, { animate: false });
    } else if (spots.length) {
      m.fitBounds(L.latLngBounds(spots.map((s) => [s.lat, s.lon] as [number, number])), { padding: [36, 36], maxZoom: 6, animate: false });
    }
    setOpen(undefined);
  }, [spots, focusId, focusKey]);

  const hoverKey = spots.find((s) => s.museums.some((x) => x.id === hoverId))?.key;
  useEffect(() => {
    for (const spot of spots) {
      markers.current.get(spot.key)?.setIcon(
        pinIcon(spot.count, {
          hover: spot.key === hoverKey,
          open: spot.key === open?.spot.key,
          focus: spot.key === focusKey,
          grey: !!focusId && spot.key !== focusKey,
        }),
      );
    }
  }, [spots, hoverKey, open, focusId, focusKey]);

  // A museum chosen outside the map (the address, or a list row) opens its card.
  useEffect(() => {
    if (!selectedId) return;
    const spot = spots.find((s) => s.museums.some((x) => x.id === selectedId));
    if (!spot || (open?.spot.key === spot.key && (!open.museum || open.museum.id === selectedId))) return;
    const marker = markers.current.get(spot.key)!;
    const museum = spot.museums.find((x) => x.id === selectedId);
    const group = layer.current;
    // On the index the pin may sit inside a cluster: zoom until it shows, then open its card.
    if (group instanceof L.MarkerClusterGroup) group.zoomToShowLayer(marker, () => setOpen({ spot, museum }));
    else setOpen({ spot, museum });
    // Only a change of the selection or of the pins reopens a card the visitor closed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, spots]);

  // Desktop: the card is a Leaflet popup on the pin. Phones get a bottom sheet instead.
  useEffect(() => {
    const m = map.current!;
    popup.current?.remove();
    popup.current = undefined;
    if (!open || phone) return;
    const p = L.popup({ closeButton: false, minWidth: 260, maxWidth: 260, offset: [0, -14], autoPanPadding: [16, 16] })
      .setLatLng([open.spot.lat, open.spot.lon])
      .setContent(popupNode);
    p.on("remove", () => setOpen((o) => (o?.spot.key === open.spot.key ? undefined : o)));
    p.openOn(m);
    popup.current = p;
    return () => {
      p.off("remove");
      p.remove();
    };
  }, [open?.spot.key, phone, popupNode]);

  const close = () => {
    setOpen(undefined);
    onSelectRef.current?.(undefined);
  };
  const card = open && (
    <PinCard
      spot={open.spot}
      museum={open.museum}
      onPick={(museum) => {
        setOpen({ spot: open.spot, museum });
        onSelectRef.current?.(museum?.id);
      }}
      onClose={close}
    />
  );

  return (
    <div className={cx(styles.wrap, className)}>
      <div ref={box} className={styles.map} role="region" aria-label={label} />
      {hint && (
        <p className={styles.hint} role="status">
          {hint}
        </p>
      )}
      {open && !phone && createPortal(card, popupNode)}
      {open && phone && (
        <div className={styles.sheet} role="dialog" aria-label={open.museum?.name ?? "Museums at this point"}>
          {card}
        </div>
      )}
    </div>
  );
}

/** What a pin opens: the museum, or a short list when several museums share the point. */
function PinCard({
  spot,
  museum,
  onPick,
  onClose,
}: {
  spot: Spot;
  museum?: MapMuseum;
  onPick: (museum: MapMuseum | undefined) => void;
  onClose: () => void;
}) {
  const closeButton = (
    <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
      ×
    </button>
  );
  if (!museum) {
    return (
      <div className={styles.card}>
        {closeButton}
        <div className={styles.cardTitle}>{spot.museums.length} museums here</div>
        <ul className={styles.shared}>
          {spot.museums.map((m) => (
            <li key={m.id}>
              <button type="button" className={styles.sharedRow} onClick={() => onPick(m)}>
                <span>{m.name}</span>
                <span className={styles.cardPlace}>{m.paintingCount}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const place = [museum.city, museum.country].filter(Boolean).join(", ");
  const thumbs = museum.paintings.filter((p) => p.imageUrl).slice(0, 4);
  return (
    <div className={styles.card}>
      {closeButton}
      {spot.museums.length > 1 && (
        <button type="button" className={styles.back} onClick={() => onPick(undefined)}>
          ‹ All {spot.museums.length} here
        </button>
      )}
      <div className={styles.cardTitle}>{museum.name}</div>
      {place && <div className={styles.cardPlace}>{place}</div>}
      <div className={styles.cardCount}>
        {museum.paintingCount} {museum.paintingCount === 1 ? "painting" : "paintings"}
      </div>
      {thumbs.length > 0 && (
        <ul className={styles.thumbs}>
          {thumbs.map((p) => (
            <li key={p.id}>
              <Link to={`/paintings/${p.id}`} title={[p.name, p.artistName].filter(Boolean).join(" · ")}>
                <img src={p.imageUrl} alt={p.name} loading="lazy" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to={museumPath(museum.id)} className={styles.open}>
        Open museum page
      </Link>
    </div>
  );
}
