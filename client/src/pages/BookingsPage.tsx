import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent, MouseEvent, ReactNode } from "react";
import { Link } from "react-router";
import { errorMessage } from "../api/client";
import { changeAppointment, listMyAppointments } from "../api/appointments";
import { createReview, listAllMyReviews } from "../api/reviews";
import ConfirmDialog from "../components/ConfirmDialog";
import { ReachBox } from "../components/ContactDisplay";
import { useApi } from "../hooks/useApi";
import {
  CLIENT_LOCATION_LABELS,
  CLIENT_STATUS_LABELS,
  BOOKINGS_CHANGED_EVENT,
  hasStarted,
  loadAllWithStatus,
  loadPastPage,
  needsConfirmation,
  sortByStart,
} from "../lib/appointments";
import { formatPrice, formatTimeRange } from "../lib/format";
import { formatPaymentMethods } from "../lib/paymentForm";
import { providerUrl } from "../lib/routes";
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
  // "Not completed": asks first, then reports it.
  const [reporting, setReporting] = useState<MyAppointment | null>(null);
  // Which booking's "Confirm and review" / report is being sent, and its
  // error (shown inside that card).
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const confirmingRef = useRef(false);
  const [confirmError, setConfirmError] = useState<{
    id: number;
    message: string;
  } | null>(null);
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
        // Confirmed but already over: these wait in Past for "Was this
        // appointment completed?".
        const now = Date.now();
        const over = confirmed.filter((item) => needsConfirmation(item, now));
        setUpcoming(
          sortByStart([
            ...requested,
            ...confirmed.filter((item) => !needsConfirmation(item, now)),
          ]),
        );
        setPast(newestFirst([...over, ...pastPage.items]));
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
    // Only confirmed bookings show payment methods and contacts (same rule
    // as the server), so a cancelled one drops them.
    const moved = {
      ...item,
      status: updated.status,
      cancel_reason: updated.cancel_reason,
      provider_payment_methods: null,
      provider_contact: null,
    };
    setUpcoming((prev) => prev.filter((other) => other.id !== item.id));
    setPast((prev) => newestFirst([moved, ...prev]));
    setNotice(`Your ${item.service.title} booking was cancelled.`);
  }

  // Replaces one past booking (after confirm or report) and tells the
  // navigation count to reload.
  function replacePast(item: MyAppointment, changes: Partial<MyAppointment>) {
    setPast((prev) =>
      prev.map((other) =>
        other.id === item.id ? { ...other, ...changes } : other,
      ),
    );
    window.dispatchEvent(new Event(BOOKINGS_CHANGED_EVENT));
  }

  // "Confirm and review": marks it completed, then opens the review
  // dialog (unless it was already reviewed or the provider is gone).
  async function confirmCompleted(
    item: MyAppointment,
    event: MouseEvent<HTMLButtonElement>,
  ) {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    openFrom(event);
    setConfirmingId(item.id);
    setConfirmError(null);
    try {
      const updated = await changeAppointment(
        api,
        item.id,
        "confirm-completion",
      );
      const completed = {
        ...item,
        status: updated.status,
        provider_payment_methods: null,
        provider_contact: null,
      };
      replacePast(item, completed);
      if (!reviewed.has(item.id) && !item.provider.is_deleted) {
        setReviewing(completed);
      } else {
        setNotice(`Marked ${item.service.title} as completed.`);
      }
    } catch (err) {
      setConfirmError({ id: item.id, message: errorMessage(err) });
    } finally {
      confirmingRef.current = false;
      setConfirmingId(null);
    }
  }

  // "Not completed", after the confirm dialog. Throws on failure so the
  // dialog shows the error.
  async function reportNotCompleted(item: MyAppointment) {
    const updated = await changeAppointment(
      api,
      item.id,
      "report-not-completed",
    );
    replacePast(item, {
      status: updated.status,
      cancel_reason: updated.cancel_reason,
      provider_payment_methods: null,
      provider_contact: null,
    });
    setNotice(`Thanks. We marked ${item.service.title} as not completed.`);
  }

  function closeDialog() {
    setCancelling(null);
    setReporting(null);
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
                  const asking = needsConfirmation(item);
                  const busy = confirmingId === item.id;
                  return (
                    <BookingCard
                      key={item.id}
                      item={item}
                      prompt={
                        asking ? (
                          <div className="bookings-prompt">
                            <p className="bookings-prompt-badge">
                              Needs your confirmation
                            </p>
                            <p className="bookings-prompt-question">
                              Was this appointment completed?
                            </p>
                            <div className="bookings-prompt-actions">
                              <button
                                type="button"
                                className="bookings-button"
                                disabled={confirmingId !== null}
                                onClick={(event) =>
                                  void confirmCompleted(item, event)
                                }
                              >
                                {busy ? "Saving…" : "Confirm and review"}
                              </button>
                              <button
                                type="button"
                                className="bookings-button bookings-button--quiet"
                                disabled={confirmingId !== null}
                                onClick={(event) => {
                                  openFrom(event);
                                  setReporting(item);
                                }}
                              >
                                Not completed
                              </button>
                            </div>
                            {confirmError?.id === item.id && (
                              <p className="bookings-error" role="alert">
                                {confirmError.message}
                              </p>
                            )}
                          </div>
                        ) : null
                      }
                    >
                      {item.status === "completed" &&
                        !item.provider.is_deleted &&
                        (rating !== undefined ? (
                          <p className="bookings-reviewed">
                            <span aria-hidden="true">{"★".repeat(rating)}</span>
                            <span>Reviewed</span>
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

      {reporting && (
        <ConfirmDialog
          title="Mark as not completed?"
          confirmLabel="Not completed"
          cancelLabel="Go back"
          onConfirm={() => reportNotCompleted(reporting)}
          onClose={closeDialog}
        >
          <p>
            <strong>{reporting.service.title}</strong> with{" "}
            {providerName(reporting)}
          </p>
          <p>It will show as cancelled, and you can't review it.</p>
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

// A deleted account arrives as "Deleted user". "Provider" covers an
// account with no name at all.
function providerName(item: MyAppointment): string {
  if (item.provider.is_deleted) return "Deleted user";
  return item.provider.business_name || item.provider.full_name || "Provider";
}

// The card shows what, who, when and the status. Everything else (where,
// notes, payment, contact, actions) opens under "View details".
function BookingCard({
  item,
  prompt,
  children,
}: {
  item: MyAppointment;
  // Always visible, under the time (e.g. "Was this appointment completed?").
  prompt?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const deleted = item.provider.is_deleted;
  const contact =
    item.status === "confirmed" && !deleted ? item.provider_contact : null;
  // "Cash, Venmo @name": plain text, never links.
  const payWith =
    item.status === "confirmed" && !deleted
      ? formatPaymentMethods(item.provider_payment_methods ?? [])
      : "";

  return (
    <li className="bookings-card">
      <div className="bookings-card-top">
        <h3 className="bookings-service">{item.service.title}</h3>
        <span className={`bookings-status bookings-status--${item.status}`}>
          {CLIENT_STATUS_LABELS[item.status]}
        </span>
      </div>
      <p className="bookings-provider">with {providerName(item)}</p>
      <p className="bookings-when">
        <time dateTime={item.start_at}>
          {formatTimeRange(item.start_at, item.end_at)}
        </time>
      </p>
      {prompt}

      <button
        type="button"
        className="bookings-toggle"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide details" : "View details"}
        <span className="bookings-visually-hidden">
          {" "}
          for {item.service.title}
        </span>
        <span className="bookings-toggle-icon" aria-hidden="true" />
      </button>

      <div id={detailsId} className="bookings-details" hidden={!open}>
        <dl className="bookings-facts">
          <div>
            <dt>Price</dt>
            <dd>{formatPrice(item.price)}</dd>
          </div>
          <div>
            <dt>Where</dt>
            <dd>
              {CLIENT_LOCATION_LABELS[item.location_type]}
              {item.location_details ? ` · ${item.location_details}` : ""}
            </dd>
          </div>
          {item.client_notes && (
            <div>
              <dt>Your notes</dt>
              <dd className="bookings-notes">{item.client_notes}</dd>
            </div>
          )}
          {payWith && (
            <div>
              <dt>Pay your provider</dt>
              <dd className="bookings-payment">{payWith}</dd>
            </div>
          )}
          {item.status === "cancelled" && item.cancel_reason && (
            <div>
              <dt>Reason</dt>
              <dd>{item.cancel_reason}</dd>
            </div>
          )}
        </dl>

        {contact && (
          <ReachBox
            title="Reach your provider"
            contacts={contact.contacts ?? []}
            email={contact.email}
            address={contact.work_address}
          />
        )}

        <div className="bookings-card-actions">
          {!deleted && (
            <Link
              to={providerUrl(item.provider.id)}
              className="bookings-button bookings-button--quiet"
            >
              View profile
            </Link>
          )}
          {children}
        </div>
      </div>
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

// Past bookings, newest start first.
function newestFirst(items: MyAppointment[]): MyAppointment[] {
  return [...items].sort(
    (a, b) => new Date(b.start_at).getTime() - new Date(a.start_at).getTime(),
  );
}
