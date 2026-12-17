import { Link } from "react-router-dom";

export default function NotFoundPage({ heading = "This painting isn’t here." }: { heading?: string }) {
  return (
    <main
      className="container"
      style={{ minHeight: "60vh", display: "flex", flexDirection: "column", justifyContent: "center", gap: 12 }}
    >
      <p className="eyebrow">404</p>
      <h1 style={{ margin: 0, fontSize: 36, letterSpacing: "-0.02em" }}>{heading}</h1>
      <p style={{ margin: 0, color: "var(--muted)" }}>
        It may have moved, or the link is wrong. <Link to="/">Back to the start</Link>
      </p>
    </main>
  );
}
