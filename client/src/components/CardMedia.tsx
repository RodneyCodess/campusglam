import { useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Link } from "react-router";
import { initials } from "../lib/format";

// The picture area of a browse card. What it shows, in priority order:
//   1. the provider's service photos (a swipeable carousel when 2+),
//   2. otherwise their profile photo,
//   3. otherwise their initials.
// A photo that fails to load is dropped, so a broken URL falls through to
// the next photo, then the next level, never a broken-image icon.
//
// The photos sit inside a link to the provider page, so tapping a photo
// opens it. The arrows and dots are buttons NEXT TO that link (a button
// inside a link is invalid HTML and would open the page too), so using
// them never navigates. Swiping only scrolls; it isn't a tap.
export default function CardMedia({
  name,
  servicePhotos,
  profilePhoto,
  to,
  linkState,
  children,
}: {
  name: string; // business name, or full name
  servicePhotos: readonly string[];
  profilePhoto: string | null;
  to: string;
  linkState?: unknown;
  children?: ReactNode; // overlays such as the "New" badge
}) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const markFailed = (url: string) =>
    setFailed((previous) => new Set(previous).add(url));

  const photos = servicePhotos.filter((url) => !failed.has(url));
  const fallback =
    profilePhoto && !failed.has(profilePhoto) ? profilePhoto : null;

  let content: ReactNode;
  if (photos.length >= 2) {
    return (
      <Carousel
        name={name}
        photos={photos}
        to={to}
        linkState={linkState}
        onPhotoError={markFailed}
      >
        {children}
      </Carousel>
    );
  } else if (photos.length === 1 || fallback) {
    const url = photos[0] ?? fallback!;
    content = (
      <img
        key={url}
        className="browse-card-photo"
        src={url}
        alt={photos.length === 1 ? `${name}: work photo` : name}
        loading="lazy"
        onError={() => markFailed(url)}
      />
    );
  } else {
    content = (
      <span className="browse-monogram" aria-hidden="true">
        {initials(name)}
      </span>
    );
  }

  return (
    <div className="browse-card-media">
      <Link
        to={to}
        state={linkState}
        className="browse-card-media-link"
        // The card's name link is the one keyboard stop; this one is for
        // mouse and touch, so Tab doesn't stop twice on the same card.
        tabIndex={-1}
        aria-label={photos.length === 0 && !fallback ? name : undefined}
      >
        {content}
      </Link>
      {children}
    </div>
  );
}

function Carousel({
  name,
  photos,
  to,
  linkState,
  onPhotoError,
  children,
}: {
  name: string;
  photos: readonly string[];
  to: string;
  linkState?: unknown;
  onPhotoError: (url: string) => void;
  children?: ReactNode;
}) {
  const trackRef = useRef<HTMLAnchorElement>(null);
  const [index, setIndex] = useState(0);
  // If a photo was dropped, the old index may be past the end.
  const current = Math.min(index, photos.length - 1);
  const count = photos.length;

  // The scroll position is the source of truth: swiping, the arrows and
  // the dots all scroll the track, and this reads which photo is showing.
  function handleScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    setIndex(Math.round(track.scrollLeft / track.clientWidth));
  }

  function goTo(target: number) {
    const track = trackRef.current;
    if (!track) return;
    const wrapped = (target + count) % count; // past the end wraps around
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    track.scrollTo({
      left: wrapped * track.clientWidth,
      behavior: reduceMotion ? "auto" : "smooth",
    });
    setIndex(wrapped);
  }

  // Left/Right arrow keys work while an arrow or dot button has focus.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(current - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(current + 1);
    }
  }

  return (
    <div
      className="browse-card-media browse-carousel"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${name}: work photos`}
    >
      <Link
        ref={trackRef}
        to={to}
        state={linkState}
        className="browse-card-media-link browse-carousel-track"
        tabIndex={-1}
        onScroll={handleScroll}
      >
        {photos.map((url, i) => (
          <img
            key={url}
            className="browse-card-photo browse-carousel-slide"
            src={url}
            alt={`${name}: work photo ${i + 1} of ${count}`}
            // The first photo loads right away; the rest when needed.
            loading={i === 0 ? "eager" : "lazy"}
            draggable={false}
            onError={() => onPhotoError(url)}
          />
        ))}
      </Link>

      {children}

      <div className="browse-carousel-controls" onKeyDown={handleKeyDown}>
        <button
          type="button"
          className="browse-carousel-arrow browse-carousel-arrow--prev"
          aria-label={`Previous photo of ${name}`}
          onClick={() => goTo(current - 1)}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <button
          type="button"
          className="browse-carousel-arrow browse-carousel-arrow--next"
          aria-label={`Next photo of ${name}`}
          onClick={() => goTo(current + 1)}
        >
          <span aria-hidden="true">›</span>
        </button>
        <div className="browse-carousel-dots">
          {photos.map((url, i) => (
            <button
              key={url}
              type="button"
              className="browse-carousel-dot"
              aria-label={`Show photo ${i + 1} of ${count}`}
              aria-current={i === current ? "true" : undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
