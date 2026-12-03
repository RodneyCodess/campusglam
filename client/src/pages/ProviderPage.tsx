import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../api/client";
import {
  getMyProvider,
  getProvider,
  listProviderReviews,
} from "../api/providers";
import BookingDialog from "../components/BookingDialog";
import LoadingScreen from "../components/LoadingScreen";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";
import {
  AUDIENCE_LABELS,
  categoryLabel,
  groupByCategory,
} from "../lib/categories";
import {
  formatDuration,
  formatPrice,
  formatShortDate,
  initials,
  isNewProvider,
} from "../lib/format";
import { describePaymentTypes } from "../lib/paymentRules";
import "../styles/provider.css";
import {
  CAMPUS_AREA_LABELS,
  type ProviderProfile,
  type ProviderService,
  type Review,
} from "../types/provider";

const REVIEWS_PAGE_SIZE = 10;
// Reviews shown before "Show more".
const REVIEWS_PREVIEW = 3;
const MAX_THUMBNAILS = 4;

// /provider?id=7 (see lib/routes.ts). A missing or invalid id shows the
// not-found state. The profile is keyed by id so every bit of state (photo
// error, reviews, retries) starts fresh when the id changes.
export default function ProviderPage() {
  const [searchParams] = useSearchParams();
  const id = searchParams.get("id");
  // Checked once here, not per profile, so moving between profiles doesn't
  // ask the server again.
  const ownProviderId = useOwnProviderId();
  return (
    <ProviderProfileView
      key={id}
      rawId={id ?? ""}
      ownProviderId={ownProviderId}
    />
  );
}

// The signed-in user's own provider profile id: null if they have none,
// undefined while still checking. Only users flagged is_provider cost a
// request (GET /api/providers/me); a failed check counts as "none", since
// the server refuses booking your own service anyway.
function useOwnProviderId(): number | null | undefined {
  const api = useApi();
  const { user, loading } = useCurrentUser();
  const userId = user?.id ?? null;
  const isProvider = user?.is_provider === true;
  const [result, setResult] = useState<{
    userId: number;
    providerId: number | null;
  } | null>(null);

  useEffect(() => {
    if (userId === null || !isProvider) {
      return;
    }
    let stale = false;
    getMyProvider(api)
      .then((profile) => {
        if (!stale) setResult({ userId, providerId: profile.id });
      })
      .catch(() => {
        // 403/404: no provider profile. Anything else: assume none.
        if (!stale) setResult({ userId, providerId: null });
      });
    return () => {
      stale = true;
    };
  }, [api, userId, isProvider]);

  if (loading) return undefined;
  if (userId === null || !isProvider) return null;
  return result?.userId === userId ? result.providerId : undefined;
}

function ProviderProfileView({
  rawId,
  ownProviderId,
}: {
  rawId: string;
  ownProviderId: number | null | undefined;
}) {
  const api = useApi();
  // Anything but a positive whole number can't be a provider; the server
  // would answer 400, so don't ask.
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;

  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [status, setStatus] = useState<
    "loading" | "ready" | "not-found" | "error"
  >(id === null ? "not-found" : "loading");
  const [attempt, setAttempt] = useState(0);
  // The service being booked (dialog open), and each row's Book button so
  // focus can go back to it when the dialog closes.
  const [booking, setBooking] = useState<ProviderService | null>(null);
  const bookButtons = useRef(new Map<number, HTMLButtonElement>());

  function closeBooking() {
    const serviceId = booking?.id;
    setBooking(null);
    if (serviceId !== undefined) {
      bookButtons.current.get(serviceId)?.focus();
    }
  }

  useEffect(() => {
    if (id === null) {
      return;
    }
    // Drop the answer if the user moves on (or retries) before it arrives.
    let stale = false;
    getProvider(api, id)
      .then((profile) => {
        if (stale) return;
        setProvider(profile);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (stale) return;
        const notFound =
          err instanceof ApiError && (err.status === 404 || err.status === 400);
        setStatus(notFound ? "not-found" : "error");
      });
    return () => {
      stale = true;
    };
  }, [api, id, attempt]);

  function retry() {
    setStatus("loading");
    setAttempt((count) => count + 1);
  }

  if (status === "loading") {
    return <LoadingScreen />;
  }

  const isOwnProfile =
    provider !== null &&
    ownProviderId !== undefined &&
    ownProviderId === provider.id;
  // Paused or shut down: the profile shows, with no Book buttons.
  const notTakingBookings =
    provider !== null && (provider.is_paused || provider.is_closed);
  // "Cash, Card and Venmo"; "" when they listed none.
  const paymentTypes = provider?.payment_types ?? [];
  const accepts = describePaymentTypes(paymentTypes);

  // The Book button for a service row, or why there isn't one.
  function renderAction(service: ProviderService): ReactNode {
    // Nothing until we know whose profile this is, so a provider never sees
    // Book flash on their own page.
    if (
      ownProviderId === undefined ||
      isOwnProfile ||
      !provider ||
      notTakingBookings
    ) {
      return null;
    }
    if (!provider.is_accepting_bookings) {
      return <p className="provider-service-closed">Not accepting bookings</p>;
    }
    return (
      <button
        type="button"
        className="provider-button provider-book"
        ref={(button) => {
          if (button) {
            bookButtons.current.set(service.id, button);
          } else {
            bookButtons.current.delete(service.id);
          }
        }}
        onClick={() => setBooking(service)}
        aria-label={`Book ${service.title}`}
      >
        Book
      </button>
    );
  }

  return (
    <div className="provider">
      <BackLink />

      {status === "not-found" && (
        <div className="provider-message">
          <p>We couldn't find that provider.</p>
          <Link to="/browse" className="provider-button">
            Back to browse
          </Link>
        </div>
      )}

      {status === "error" && (
        <div className="provider-message" role="alert">
          <p>
            Couldn't load this profile. Check your connection and try again.
          </p>
          <button type="button" className="provider-button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {status === "ready" && provider && id !== null && (
        <>
          <ProviderHeader provider={provider} />

          {notTakingBookings ? (
            <p className="provider-notice">
              This provider isn't taking bookings.
            </p>
          ) : (
            !provider.is_accepting_bookings && (
              <p className="provider-notice">
                Not accepting bookings right now.
              </p>
            )
          )}

          {provider.bio && <p className="provider-bio">{provider.bio}</p>}

          {/* Only sent when the provider made it public. */}
          {provider.work_address?.trim() && (
            <p className="provider-address">
              <span className="provider-address-label">Address</span>
              {provider.work_address.trim()}
            </p>
          )}

          {accepts && (
            <p className="provider-address">
              <span className="provider-address-label">Accepts:</span>
              {accepts}
            </p>
          )}

          <section
            className="provider-section"
            aria-labelledby="provider-services-title"
          >
            <h2 id="provider-services-title" className="provider-section-title">
              Services
            </h2>
            <p className="provider-payment-note">
              Payment is made directly to the provider at the appointment.
            </p>
            {isOwnProfile && provider.services.length > 0 && (
              <div className="provider-own-note">
                <p>This is your profile.</p>
                <p>
                  Want to edit your profile?{" "}
                  <Link to="/dashboard" className="provider-own-link">
                    Go to dashboard
                  </Link>
                </p>
              </div>
            )}
            {provider.services.length === 0 ? (
              <p className="provider-empty">No services listed yet.</p>
            ) : (
              groupByCategory(provider.services).map((group) => (
                <section
                  key={group.category}
                  className="provider-category"
                  aria-labelledby={`provider-category-${group.category}`}
                >
                  <h3
                    id={`provider-category-${group.category}`}
                    className="provider-category-title"
                  >
                    {categoryLabel(group.category)}
                  </h3>
                  <ul className="provider-services">
                    {group.items.map((service) => (
                      <ServiceRow
                        key={service.id}
                        service={service}
                        action={renderAction(service)}
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </section>

          {booking && (
            <BookingDialog
              key={booking.id}
              providerId={provider.id}
              businessName={
                provider.business_name || provider.full_name || "Provider"
              }
              service={booking}
              contactTypes={provider.contact_types ?? []}
              paymentTypes={paymentTypes}
              onClose={closeBooking}
            />
          )}

          <ReviewsSection providerId={id} />
        </>
      )}
    </div>
  );
}

// Goes back in history when the user came from Browse, so their search and
// filters are still there. Otherwise (shared link, refresh) it's a plain link.
function BackLink() {
  const location = useLocation();
  const navigate = useNavigate();
  const fromBrowse =
    (location.state as { fromBrowse?: boolean } | null)?.fromBrowse === true;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    // Let modified clicks (new tab, etc.) open /browse normally.
    if (
      !fromBrowse ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(-1);
  }

  return (
    <Link to="/browse" className="provider-back" onClick={handleClick}>
      <span aria-hidden="true">←</span> Back to browse
    </Link>
  );
}

function ProviderHeader({ provider }: { provider: ProviderProfile }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const name = provider.business_name || provider.full_name || "Provider";
  const area = provider.campus_area
    ? CAMPUS_AREA_LABELS[provider.campus_area]
    : undefined;
  const isNew = isNewProvider(provider.created_at);
  const handle = provider.instagram_handle?.trim().replace(/^@/, "") ?? "";

  return (
    <header className="provider-header">
      {provider.photo_url && !photoFailed ? (
        <img
          className="provider-avatar"
          src={provider.photo_url}
          alt=""
          onError={() => setPhotoFailed(true)}
        />
      ) : (
        <span className="provider-avatar provider-monogram" aria-hidden="true">
          {initials(name)}
        </span>
      )}

      <div className="provider-header-text">
        <div className="provider-title-row">
          <h1 className="provider-name">{name}</h1>
          {isNew && <span className="provider-badge">New</span>}
        </div>
        {provider.business_name && (
          <p className="provider-full-name">{provider.full_name}</p>
        )}
        <ul className="provider-facts">
          {/* Older rows may hold an area the app no longer offers; skip it. */}
          {area && <li>{area}</li>}
          {provider.rating_avg === null || provider.review_count === 0 ? (
            <li>No reviews yet</li>
          ) : (
            <>
              <li className="provider-fact-rating">
                <span className="provider-stars" aria-hidden="true">
                  {"★".repeat(Math.round(provider.rating_avg))}
                  <span className="provider-stars-empty">
                    {"★".repeat(5 - Math.round(provider.rating_avg))}
                  </span>
                </span>
                <span aria-hidden="true">{provider.rating_avg.toFixed(1)}</span>
                <span className="provider-visually-hidden">
                  Rated {provider.rating_avg.toFixed(1)} out of 5
                </span>
              </li>
              <li>
                {provider.review_count}{" "}
                {provider.review_count === 1 ? "review" : "reviews"}
              </li>
            </>
          )}
          {handle && (
            <li>
              <a
                className="provider-instagram"
                href={`https://instagram.com/${encodeURIComponent(handle)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                @{handle}
                <span className="provider-visually-hidden">
                  {" "}
                  on Instagram (opens in a new tab)
                </span>
              </a>
            </li>
          )}
        </ul>
      </div>
    </header>
  );
}

function ServiceRow({
  service,
  action,
}: {
  service: ProviderService;
  action: ReactNode;
}) {
  const audience =
    service.category === "haircut"
      ? AUDIENCE_LABELS[service.audience]
      : undefined;
  // The category is the section heading, so it isn't repeated here.
  const meta = [audience, formatDuration(service.duration_min)].filter(Boolean);
  const thumbnails = service.images.slice(0, MAX_THUMBNAILS);

  return (
    <li className="provider-service">
      <div className="provider-service-main">
        <div className="provider-service-head">
          <h4 className="provider-service-title">{service.title}</h4>
          <p className="provider-service-price">{formatPrice(service.price)}</p>
        </div>
        <p className="provider-service-meta">{meta.join(" · ")}</p>
        {service.description && (
          <p className="provider-service-description">{service.description}</p>
        )}
        {thumbnails.length > 0 && (
          <ul className="provider-thumbs">
            {thumbnails.map((image) => (
              <li key={image.id}>
                <img
                  className="provider-thumb"
                  src={image.url}
                  alt={service.title}
                  loading="lazy"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* Book button, or why there isn't one */}
      <div className="provider-service-action">{action}</div>
    </li>
  );
}

function ReviewsSection({ providerId }: { providerId: number }) {
  const api = useApi();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [summary, setSummary] = useState<{
    rating_avg: number | null;
    review_count: number;
  } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  // Next offset to fetch; changing it (Load more, Try again) runs the effect.
  const [request, setRequest] = useState({ offset: 0, attempt: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  // First REVIEWS_PREVIEW reviews until "Show more" is pressed.
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let stale = false;
    listProviderReviews(api, providerId, {
      limit: REVIEWS_PAGE_SIZE,
      offset: request.offset,
    })
      .then((page) => {
        if (stale) return;
        setSummary({
          rating_avg: page.rating_avg,
          review_count: page.review_count,
        });
        setReviews((prev) => {
          if (request.offset === 0) return page.reviews;
          // A review added meanwhile shifts the pages; skip repeats.
          const shown = new Set(prev.map((review) => review.id));
          return [
            ...prev,
            ...page.reviews.filter((review) => !shown.has(review.id)),
          ];
        });
        setStatus("ready");
        setLoadingMore(false);
      })
      .catch(() => {
        if (stale) return;
        if (request.offset === 0) {
          setStatus("error");
        } else {
          setLoadMoreFailed(true);
        }
        setLoadingMore(false);
      });
    return () => {
      stale = true;
    };
  }, [api, providerId, request]);

  function loadMore() {
    setLoadingMore(true);
    setLoadMoreFailed(false);
    setRequest((prev) => ({
      offset: reviews.length,
      attempt: prev.attempt + 1,
    }));
  }

  function retry() {
    setStatus("loading");
    setRequest((prev) => ({ offset: 0, attempt: prev.attempt + 1 }));
  }

  const hasMore = summary !== null && reviews.length < summary.review_count;
  const shownReviews = expanded ? reviews : reviews.slice(0, REVIEWS_PREVIEW);
  const canShowMore = expanded
    ? hasMore
    : reviews.length > REVIEWS_PREVIEW || hasMore;

  function showMore() {
    if (!expanded) {
      setExpanded(true);
      // Already have more than the preview: just show them.
      if (reviews.length > REVIEWS_PREVIEW) return;
    }
    if (hasMore) loadMore();
  }

  return (
    <section
      className="provider-section"
      aria-labelledby="provider-reviews-title"
    >
      <h2 id="provider-reviews-title" className="provider-section-title">
        Reviews
      </h2>

      {status === "loading" && (
        <p className="provider-loading" role="status">
          Loading reviews…
        </p>
      )}

      {status === "error" && (
        <div className="provider-inline-error" role="alert">
          <p>Couldn't load reviews.</p>
          <button
            type="button"
            className="provider-button provider-button--outline"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      )}

      {status === "ready" && summary && (
        <>
          {summary.rating_avg === null || summary.review_count === 0 ? (
            <p className="provider-empty">No reviews yet.</p>
          ) : (
            <>
              {/* The average and count are in the header already. */}
              <ul className="provider-reviews">
                {shownReviews.map((review) => (
                  <li key={review.id} className="provider-review">
                    <div className="provider-review-head">
                      <Stars rating={review.rating} />
                      <span className="provider-review-name">
                        {review.reviewer_name}
                      </span>
                      <time
                        className="provider-review-date"
                        dateTime={review.created_at}
                      >
                        {formatShortDate(review.created_at)}
                      </time>
                    </div>
                    {review.comment && (
                      <p className="provider-review-comment">
                        {review.comment}
                      </p>
                    )}
                  </li>
                ))}
              </ul>

              {loadMoreFailed && (
                <p className="provider-load-error" role="alert">
                  Couldn't load more reviews.
                </p>
              )}
              {canShowMore && (
                <div className="provider-load-more">
                  <button
                    type="button"
                    className="provider-button provider-button--outline"
                    onClick={showMore}
                    disabled={loadingMore}
                  >
                    {loadingMore
                      ? "Loading…"
                      : loadMoreFailed
                        ? "Try again"
                        : "Show more"}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

// Gold stars for a 1 to 5 rating, read out as "4 out of 5".
function Stars({ rating }: { rating: number }) {
  const filled = Math.max(0, Math.min(5, rating));
  return (
    <span
      className="provider-stars"
      role="img"
      aria-label={`${filled} out of 5`}
    >
      <span aria-hidden="true">{"★".repeat(filled)}</span>
      <span className="provider-stars-empty" aria-hidden="true">
        {"★".repeat(5 - filled)}
      </span>
    </span>
  );
}
