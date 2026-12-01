import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent, MouseEvent, ReactNode } from "react";
import { Link } from "react-router";
import { errorMessage } from "../api/client";
import { changeAppointment, listMyAppointments } from "../api/appointments";
import { createReview, listAllMyReviews } from "../api/reviews";
import ConfirmDialog from "../components/ConfirmDialog";
import { useApi } from "../hooks/useApi";
import {
  CLIENT_LOCATION_LABELS,
  CLIENT_STATUS_LABELS,
  hasStarted,
  loadAllWithStatus,
  loadPastPage,
  sortByStart,
} from "../lib/appointments";
import { formatPrice, formatTimeRange } from "../lib/format";
import "../styles/bookings.css";
import type { AppointmentListParams, MyAppointment } from "../types/provider";

const COMMENT_MAX = 1000;
const RATING_WORDS = ["", "Poor", "Fair", "Good", "Great", "Excellent"];

// /bookings: the signed-in user's bookings as a client.
export default function BookingsPage() {
  const api = useApi();
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [upcoming, setUpcoming] = useState<MyAppointment[]>([]);
  const [past, setPast] = useState<MyAppointment[]>([]);
  const [pastNext, setPastNext] = useState(0);
  const [pastHasMore, setPastHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  // appointment_id -> the rating given, for appointments already reviewed.
  const [reviewed, setReviewed] = useState<Map<number, number>>(new Map());
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [cancelling, setCancelling] = useState<MyAppointment | null>(null);
  const [reviewing, setReviewing] = useState<MyAppointment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Focus goes back to the button that opened a dialog.
  const opener = useRef<HTMLElement | null>(null);

  const list = useCallback(
    (params: AppointmentListParams) => listMyAppointments(api, params),
    [api],
  );

  useEffect(() => {
    let stale = false;
    Promise.all([
      loadAllWithStatus(list, "requested"),
      loadAllWithStatus(list, "confirmed"),
      loadPastPage(list, 0),
      listAllMyReviews(api),
    ])
      .then(([requested, confirmed, pastPage, reviews]) => {
        if (stale) return;
        setUpcoming(sortByStart([...requested, ...confirmed]));
        setPast(pastPage.items);
        setPastNext(pastPage.nextOffset);
        setPastHasMore(pastPage.hasMore);
        setReviewed(
          new Map(
            reviews.map((review) => [review.appointment_id, review.rating]),
          ),
        );
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (stale) return;
        setLoadError(errorMessage(err));
        setStatus("error");
      });
    return () => {
      stale = true;
    };
  }, [api, list, attempt]);

  async function loadMorePast() {
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await loadPastPage(list, pastNext);
      setPast((prev) => {
        const shown = new Set(prev.map((item) => item.id));
        return [...prev, ...page.items.filter((item) => !shown.has(item.id))];
      });
      setPastNext(page.nextOffset);
      setPastHasMore(page.hasMore);
    } catch (err) {
      setLoadMoreError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }

  async function cancelBooking(item: MyAppointment) {
    const updated = await changeAppointment(api, item.id, "cancel");
    const moved = { ...item, status: updated.status };
    setUpcoming((prev) => prev.filter((other) => other.id !== item.id));
    setPast((prev) =>
      [moved, ...prev].sort(
        (a, b) =>
          new Date(b.start_at).getTime() - new Date(a.start_at).getTime(),
      ),
    );
    setNotice(`Your ${item.service.title} booking was cancelled.`);
  }

  function closeDialog() {
    setCancelling(null);
    setReviewing(null);
    opener.current?.focus();
  }

  function openFrom(event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget;
    setNotice(null);
  }

  if (status === "loading") {
    return (
      <div className="bookings">
        <BookingsHeader />
        <p className="bookings-loading" role="status">
          Loading your bookings…
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="bookings">
        <BookingsHeader />
        <div className="bookings-message" role="alert">
          <p>Couldn't load your bookings. {loadError}</p>
          <button
            type="button"
            className="bookings-button"
            onClick={() => {
              setStatus("loading");
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const nothingYet = upcoming.length === 0 && past.length === 0;

  return (
    <div className="bookings">
      <BookingsHeader />

      <p className="bookings-notice" role="status">
        {notice}
      </p>

      {nothingYet ? (
        <div className="bookings-message">
          <p className="bookings-message-title">No bookings yet</p>
          <p>Find a UB student for your next cut, set or style.</p>
          <Link to="/browse" className="bookings-button">
            Browse providers
          </Link>
        </div>
      ) : (
        <>
          <section
            className="bookings-section"
            aria-labelledby="bookings-upcoming-title"
          >
            <h2 id="bookings-upcoming-title" className="bookings-section-title">
              Upcoming
            </h2>
            {upcoming.length === 0 ? (
              <p className="bookings-empty">
                Nothing coming up.{" "}
                <Link to="/browse" className="bookings-link">
                  Browse providers
                </Link>
              </p>
            ) : (
              <ul className="bookings-list">
                {upcoming.map((item) => (
                  <BookingCard key={item.id} item={item}>
                    {!hasStarted(item) && (
                      <button
                        type="button"
                        className="bookings-button bookings-button--outline"
                        onClick={(event) => {
                          openFrom(event);
                          setCancelling(item);
                        }}
                        aria-label={`Cancel ${item.service.title}`}
                      >
                        Cancel
                      </button>
                    )}
                  </BookingCard>
                ))}
              </ul>
            )}
          </section>

          <section
            className="bookings-section"
            aria-labelledby="bookings-past-title"
          >
            <h2 id="bookings-past-title" className="bookings-section-title">
              Past
            </h2>
            {past.length === 0 && !pastHasMore ? (
              <p className="bookings-empty">No past bookings yet.</p>
            ) : (
              <ul className="bookings-list">
                {past.map((item) => {
                  const rating = reviewed.get(item.id);
                  return (
                    <BookingCard key={item.id} item={item}>
                      {item.status === "completed" &&
                        (rating !== undefined ? (
                          <p className="bookings-reviewed">
                            <span aria-hidden="true">{"★".repeat(rating)}</span>
                            <span>You reviewed this</span>
                          </p>
                        ) : (
                          <button
                            type="button"
                            className="bookings-button"
                            onClick={(event) => {
                              openFrom(event);
                              setReviewing(item);
                            }}
                            aria-label={`Leave a review for ${item.service.title}`}
                          >
                            Leave a review
                          </button>
                        ))}
                    </BookingCard>
                  );
                })}
              </ul>
            )}
            {loadMoreError && (
              <p className="bookings-error" role="alert">
                {loadMoreError}
              </p>
            )}
            {pastHasMore && (
              <div className="bookings-load-more">
                <button
                  type="button"
                  className="bookings-button bookings-button--outline"
                  onClick={() => void loadMorePast()}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {cancelling && (
        <ConfirmDialog
          title="Cancel this booking?"
          confirmLabel="Cancel booking"
          cancelLabel="Keep it"
          onConfirm={() => cancelBooking(cancelling)}
          onClose={closeDialog}
        >
          <p>
            <strong>{cancelling.service.title}</strong> with{" "}
            {providerName(cancelling)}
          </p>
          <p>{formatTimeRange(cancelling.start_at, cancelling.end_at)}</p>
        </ConfirmDialog>
      )}

      {reviewing && (
        <ReviewDialog
          item={reviewing}
          onSubmit={async (rating, comment) => {
            await createReview(api, {
              appointment_id: reviewing.id,
              rating,
              comment: comment || null,
            });
            setReviewed((prev) => new Map(prev).set(reviewing.id, rating));
            setNotice("Thanks for your review.");
          }}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}

function BookingsHeader() {
  return (
    <header className="bookings-header">
      <h1 className="bookings-title">My bookings</h1>
      <p className="bookings-subtitle">All times are New York time.</p>
    </header>
  );
}

function providerName(item: MyAppointment): string {
  return item.provider.business_name || item.provider.full_name;
}

function BookingCard({
  item,
  children,
}: {
  item: MyAppointment;
  children?: ReactNode;
}) {
  return (
    <li className="bookings-card">
      <div className="bookings-card-main">
        <div className="bookings-card-top">
          <span className={`bookings-status bookings-status--${item.status}`}>
            {CLIENT_STATUS_LABELS[item.status]}
          </span>
          <span className="bookings-price">{formatPrice(item.price)}</span>
        </div>
        <h3 className="bookings-service">{item.service.title}</h3>
        <p className="bookings-provider">
          with{" "}
          <Link to={`/providers/${item.provider.id}`} className="bookings-link">
            {providerName(item)}
          </Link>
        </p>
        <p className="bookings-when">
          <time dateTime={item.start_at}>
            {formatTimeRange(item.start_at, item.end_at)}
          </time>
        </p>
        <p className="bookings-where">
          {CLIENT_LOCATION_LABELS[item.location_type]}
          {item.location_details ? ` · ${item.location_details}` : ""}
        </p>
        {item.client_notes && (
          <p className="bookings-notes">Your notes: {item.client_notes}</p>
        )}
      </div>
      {children && <div className="bookings-card-actions">{children}</div>}
    </li>
  );
}

// "Leave a review": 1 to 5 stars plus an optional comment, in a <dialog>.
function ReviewDialog({
  item,
  onSubmit,
  onClose,
}: {
  item: MyAppointment;
  onSubmit: (rating: number, comment: string) => Promise<void>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const commentId = useId();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function close() {
    if (!sending) dialogRef.current?.close();
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (rating < 1) {
      setError("Pick a rating from 1 to 5 stars.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await onSubmit(rating, comment.trim());
      setSending(false);
      dialogRef.current?.close();
    } catch (err) {
      setError(errorMessage(err));
      setSending(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="bookings-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (sending) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <form
        className="bookings-dialog-panel"
        onSubmit={handleSubmit}
        noValidate
      >
        <p className="bookings-dialog-eyebrow">{providerName(item)}</p>
        <h2 id={titleId} className="bookings-dialog-title">
          Review {item.service.title}
        </h2>

        <fieldset className="bookings-stars">
          <legend className="bookings-label">Your rating</legend>
          <div className="bookings-stars-row">
            {[1, 2, 3, 4, 5].map((value) => (
              <label
                key={value}
                className={`bookings-star${value <= rating ? " bookings-star--on" : ""}`}
              >
                <input
                  type="radio"
                  name="review-rating"
                  value={value}
                  checked={rating === value}
                  onChange={() => {
                    setRating(value);
                    setError(null);
                  }}
                  className="bookings-visually-hidden"
                />
                <span aria-hidden="true">★</span>
                <span className="bookings-visually-hidden">
                  {value} {value === 1 ? "star" : "stars"}
                </span>
              </label>
            ))}
            <span className="bookings-star-word" aria-hidden="true">
              {RATING_WORDS[rating]}
            </span>
          </div>
        </fieldset>

        <div className="bookings-comment-head">
          <label htmlFor={commentId} className="bookings-label">
            Comment (optional)
          </label>
          <span className="bookings-counter" aria-hidden="true">
            {comment.length}/{COMMENT_MAX}
          </span>
        </div>
        <textarea
          id={commentId}
          className="bookings-textarea"
          rows={4}
          maxLength={COMMENT_MAX}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />

        <p className="bookings-error" role="alert">
          {error}
        </p>

        <div className="bookings-dialog-actions">
          <button
            type="button"
            className="bookings-button bookings-button--outline"
            onClick={close}
            disabled={sending}
          >
            Not now
          </button>
          <button type="submit" className="bookings-button" disabled={sending}>
            {sending ? "Sending…" : "Post review"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
