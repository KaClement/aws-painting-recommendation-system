import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Popover.module.css";

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  align?: "start" | "end";
}

/**
 * A small panel anchored under its trigger. Place it inside a
 * position: relative wrapper next to the trigger. Closes on Escape or a
 * click outside the wrapper.
 */
export default function Popover({ open, onClose, label, children, align = "start" }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const wrapper = ref.current?.parentElement;
    const onDown = (e: PointerEvent) => {
      if (wrapper && !wrapper.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div ref={ref} className={`${styles.popover} ${align === "end" ? styles.end : ""}`} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}
