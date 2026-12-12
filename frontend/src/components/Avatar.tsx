interface AvatarProps {
  handle: string;
  color: string;
  size?: number;
}

export default function Avatar({ handle, color, size = 36 }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        flex: `0 0 ${size}px`,
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        color: "var(--text)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.round(size * 0.4),
        fontWeight: 600,
      }}
    >
      {handle.charAt(0).toUpperCase()}
    </span>
  );
}
