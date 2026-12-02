import type { ReactNode, RefObject } from "react";
import { Link } from "react-router";

// One dashboard screen: a Back button and the title, then the content.
// The title takes focus when the screen opens (tabIndex -1).
export function Screen({
  title,
  titleRef,
  onBack,
  children,
}: {
  title: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <div className="dash-screen">
      <div className="dash-screen-top">
        <button type="button" className="dash-back" onClick={onBack}>
          <span className="dash-back-arrow" aria-hidden="true">
            ←
          </span>
          Back
        </button>
        <h1 ref={titleRef} className="dash-screen-title" tabIndex={-1}>
          {title}
        </h1>
      </div>
      {children}
    </div>
  );
}

// A large row that opens another screen. A real link, so it also works
// with "open in new tab".
export function MenuRow({
  id,
  search,
  state,
  label,
  meta,
  badge,
}: {
  id: string;
  search: string;
  state: unknown; // history state, see openedFrom()
  label: string;
  meta?: string;
  badge?: { count: number; label: string };
}) {
  return (
    <li>
      <Link id={id} to={{ search }} state={state} className="dash-row">
        <span className="dash-row-label">{label}</span>
        {meta && <span className="dash-row-meta">{meta}</span>}
        {badge && badge.count > 0 && (
          <span className="dash-badge">
            {badge.count}
            <span className="dash-visually-hidden"> {badge.label}</span>
          </span>
        )}
        <span className="dash-row-chevron" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function MenuRows({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <nav aria-label={label}>
      <ul className="dash-rows">{children}</ul>
    </nav>
  );
}
