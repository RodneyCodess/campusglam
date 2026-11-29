import { useState } from "react";
import type { CSSProperties } from "react";
import "../styles/loading.css";

// Full-screen app loading: dark screen with a gold spinner. index.html shows
// the same markup before JavaScript loads, so swapping to this has no jump.
// Page-level loading (like the Browse results) has its own placeholders.
export default function LoadingScreen() {
  // Time since page load. The index.html spinner has been turning since then,
  // so starting this one at the same point keeps the arc from jumping.
  const [elapsed] = useState(() => Math.round(performance.now()));

  return (
    <div
      className="loading-screen"
      role="status"
      style={{ "--loading-elapsed": `${elapsed}ms` } as CSSProperties}
    >
      <span className="loading-spinner" aria-hidden="true" />
      <span className="loading-label">Loading</span>
    </div>
  );
}
