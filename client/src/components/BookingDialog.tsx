import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import { createAppointment, listSlots } from "../api/providers";
import ContactRows from "./ContactRows";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";
import {
  checkContactRows,
  type ContactRowErrors,
  contactRowsFrom,
  type ContactRowsValue,
  type ContactType,
  describeContactTypes,
  isBlankContactRows,
} from "../lib/contact";
import { formatPrice } from "../lib/format";
import { type PaymentType, describePaymentTypes } from "../lib/paymentRules";
import "../styles/booking.css";
import type { LocationType, ProviderService, Slot } from "../types/provider";

const TIME_ZONE = "America/New_York";
const MAX_DAYS_AHEAD = 60; // same limit as the slots endpoint
const DETAILS_MAX = 200;
const NOTES_MAX = 500;

const LOCATION_OPTIONS: { value: LocationType; label: string }[] = [
  { value: "provider_place", label: "Their place" },
  { value: "client_place", label: "My place" },
  { value: "campus_spot", label: "A campus spot" },
];

// Today's date in New York as "YYYY-MM-DD" (en-CA formats dates that way).
function todayInNewYork(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// Calendar math on "YYYY-MM-DD" strings. Done in UTC on purpose: these are
// New York calendar days, and UTC has no daylight saving to shift them.
function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

function formatDay(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

// "Sat, Nov 28"
function longLabel(date: string): string {
  return formatDay(date, { weekday: "short", month: "short", day: "numeric" });
}

type SlotsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; slots: Slot[] }
  | { status: "error"; message: string };

interface BookingDialogProps {
  providerId: number;
  businessName: string;
  service: ProviderService;
  // Which kinds of contact the provider listed (never the values).
  contactTypes?: readonly ContactType[];
  // Which payment methods the provider takes (never the handles).
  paymentTypes?: readonly PaymentType[];
  // Called after the dialog closes (Esc, Close, backdrop click).
  onClose: () => void;
}

// The booking form, in a native modal <dialog> (Esc and focus trapping come
// from the browser). Mount it to open it; it unmounts through onClose.
export default function BookingDialog({
  providerId,
  businessName,
  service,
  contactTypes = [],
  paymentTypes = [],
  onClose,
}: BookingDialogProps) {
  const api = useApi();
  const { user, refresh } = useCurrentUser();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const successRef = useRef<HTMLHeadingElement>(null);

  // Fixed for the life of the dialog, so a dialog left open past midnight
  // keeps a consistent range (the server rejects past dates anyway).
  const [today] = useState(todayInNewYork);
  const lastDay = addDays(today, MAX_DAYS_AHEAD);

  const [date, setDate] = useState<string | null>(null);
  const [dateHint, setDateHint] = useState<string | null>(null);
  const [slotsState, setSlotsState] = useState<SlotsState>({ status: "idle" });
  // Bumped to fetch the same date's slots again (after a 409, or Retry).
  const [slotsReload, setSlotsReload] = useState(0);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [location, setLocation] = useState<LocationType | null>(null);
  const [details, setDetails] = useState("");
  const [notes, setNotes] = useState("");
  // How the provider can reach you: prefilled from the account, optional.
  // Fixed when the dialog opens: "Save to my account" is only offered to
  // accounts that had no contacts then.
  const [hasSavedContact] = useState(
    () => (user?.contact_methods?.length ?? 0) > 0,
  );
  const [contactRows, setContactRows] = useState<ContactRowsValue>(() =>
    contactRowsFrom(user?.contact_methods),
  );
  const [contactErrors, setContactErrors] = useState<ContactRowErrors>({});
  const [saveContact, setSaveContact] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sent, setSent] = useState(false);
  // "Cash, Card and Venmo"; "" when they listed none.
  const accepts = describePaymentTypes(paymentTypes);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  useEffect(() => {
    if (sent) {
      successRef.current?.focus();
    }
  }, [sent]);

  // Load the times whenever the date changes. Answers for an older date
  // (or after the dialog closes) are ignored.
  useEffect(() => {
    if (date === null) {
      return;
    }
    let stale = false;
    setSlotsState({ status: "loading" });
    listSlots(api, providerId, { serviceId: service.id, date })
      .then((response) => {
        if (!stale) {
          setSlotsState({ status: "ready", slots: response.slots });
        }
      })
      .catch((err: unknown) => {
        if (stale) return;
        // 400/404/409 carry a message meant for people ("This provider
        // isn't accepting bookings right now.").
        const message =
          err instanceof ApiError && err.status >= 400 && err.status < 500
            ? err.message
            : "Couldn't load times. Check your connection and try again.";
        setSlotsState({ status: "error", message });
      });
    return () => {
      stale = true;
    };
  }, [api, providerId, service.id, date, slotsReload]);

  function pickDate(next: string) {
    setDateHint(null);
    if (next === date) {
      return;
    }
    setDate(next);
    setSlot(null);
    setFormError(null);
  }

  function handleDateInput(value: string) {
    if (value === "") {
      return;
    }
    if (value < today || value > lastDay) {
      setDateHint(`Pick a date between today and ${longLabel(lastDay)}.`);
      return;
    }
    pickDate(value);
  }

  function close() {
    dialogRef.current?.close();
  }

  // A click on the dark backdrop lands on the <dialog> itself.
  function handleDialogClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) {
      close();
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (sendingRef.current) {
      return;
    }
    if (!date || !slot) {
      setFormError("Pick a date and time first.");
      return;
    }
    if (!location) {
      setFormError("Choose where to meet.");
      return;
    }
    // Blank rows mean no contact; anything typed must be valid.
    const checked = checkContactRows(contactRows);
    if (checked.errors) {
      setContactErrors(checked.errors);
      setFormError("Check how they can reach you.");
      return;
    }
    const clientContacts = checked.contacts;
    const saving = clientContacts.length > 0 && !hasSavedContact && saveContact;

    sendingRef.current = true;
    setSending(true);
    setFormError(null);
    setContactErrors({});
    try {
      await createAppointment(api, {
        service_id: service.id,
        start_at: slot.start_at,
        location_type: location,
        location_details: details.trim() || undefined,
        client_notes: notes.trim() || undefined,
        ...(clientContacts.length > 0
          ? {
              client_contact_methods: clientContacts,
              save_contact: saving || undefined,
            }
          : {}),
      });
      setSent(true);
      if (saving) {
        // Best effort: the booking already went through.
        refresh().catch(() => undefined);
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 400 || err.status === 409)
      ) {
        // Usually the time was taken. Keep everything else, drop the time
        // and show what's open now.
        setFormError(err.message);
        setSlot(null);
        setSlotsReload((count) => count + 1);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const titleId = `booking-title-${service.id}`;

  return (
    <dialog
      ref={dialogRef}
      className="booking-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleDialogClick}
    >
      <div className="booking-panel">
        <header className="booking-header">
          <div>
            <p className="booking-eyebrow">{businessName}</p>
            <h2 id={titleId} className="booking-title">
              {service.title}
            </h2>
            <p className="booking-service-meta">
              {service.duration_min} min · {formatPrice(service.price)}
            </p>
          </div>
          <button
            type="button"
            className="booking-close"
            onClick={close}
            aria-label="Close"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>

        {sent ? (
          <div className="booking-success">
            <h3
              ref={successRef}
              tabIndex={-1}
              className="booking-success-title"
            >
              Request sent
            </h3>
            <p className="booking-success-text">
              {businessName} will accept or decline. You'll see it in My
              bookings.
            </p>
            <div className="booking-actions">
              <Link to="/bookings" className="booking-button">
                View my bookings
              </Link>
              <button
                type="button"
                className="booking-button booking-button--outline"
                onClick={close}
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form className="booking-form" onSubmit={handleSubmit} noValidate>
            {/* 1. Date: today through 60 days ahead, New York time. Starts
                empty so the person picks their own day. */}
            <div className="booking-fieldset">
              <label htmlFor="booking-date" className="booking-label">
                Date
              </label>
              <input
                id="booking-date"
                className="booking-input booking-date-input"
                type="date"
                min={today}
                max={lastDay}
                value={date ?? ""}
                onChange={(event) => handleDateInput(event.target.value)}
                aria-describedby={dateHint ? "booking-date-hint" : undefined}
              />
              {dateHint && (
                <p id="booking-date-hint" className="booking-hint" role="alert">
                  {dateHint}
                </p>
              )}
            </div>

            {/* 2. Time */}
            <fieldset className="booking-fieldset">
              <legend className="booking-label">Time</legend>
              <div aria-live="polite">
                {date === null && (
                  <p className="booking-muted">
                    Pick a date to see open times.
                  </p>
                )}
                {date !== null && slotsState.status === "loading" && (
                  <p className="booking-muted booking-loading">
                    Loading times…
                  </p>
                )}
                {date !== null && slotsState.status === "error" && (
                  <div className="booking-slots-error">
                    <p className="booking-hint">{slotsState.message}</p>
                    <button
                      type="button"
                      className="booking-chip"
                      onClick={() => setSlotsReload((count) => count + 1)}
                    >
                      Try again
                    </button>
                  </div>
                )}
                {date !== null &&
                  slotsState.status === "ready" &&
                  slotsState.slots.length === 0 && (
                    <p className="booking-muted">
                      No times available this day. Try another date.
                    </p>
                  )}
              </div>
              {date !== null &&
                slotsState.status === "ready" &&
                slotsState.slots.length > 0 && (
                  <div className="booking-chips">
                    {slotsState.slots.map((option) => (
                      <button
                        key={option.start_at}
                        type="button"
                        className="booking-chip"
                        aria-pressed={slot?.start_at === option.start_at}
                        onClick={() => {
                          setSlot(option);
                          setFormError(null);
                        }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
            </fieldset>

            {/* 3. Where */}
            <fieldset className="booking-fieldset">
              <legend className="booking-label">Where</legend>
              <div className="booking-radios">
                {LOCATION_OPTIONS.map((option) => (
                  <label key={option.value} className="booking-radio">
                    <input
                      type="radio"
                      name="booking-location"
                      value={option.value}
                      checked={location === option.value}
                      onChange={() => {
                        setLocation(option.value);
                        setFormError(null);
                      }}
                      required
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              <label htmlFor="booking-details" className="booking-sublabel">
                Details (optional)
              </label>
              <input
                id="booking-details"
                className="booking-input"
                type="text"
                maxLength={DETAILS_MAX}
                placeholder="Building, room or meeting spot"
                autoComplete="off"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                aria-describedby="booking-details-hint"
              />
              <p id="booking-details-hint" className="booking-help">
                Meet in a public spot on campus if you can.
              </p>
            </fieldset>

            {/* 4. Notes */}
            <div className="booking-fieldset">
              <div className="booking-notes-head">
                <label htmlFor="booking-notes" className="booking-label">
                  Notes (optional)
                </label>
                <span className="booking-counter" aria-hidden="true">
                  {notes.length}/{NOTES_MAX}
                </span>
              </div>
              <textarea
                id="booking-notes"
                className="booking-input booking-textarea"
                rows={3}
                maxLength={NOTES_MAX}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>

            {/* 5. How they can reach you (optional). They always get your
                UB email. */}
            <div className="booking-fieldset">
              <ContactRows
                value={contactRows}
                onChange={(next) => {
                  setContactRows(next);
                  if (Object.keys(contactErrors).length > 0) {
                    setContactErrors({});
                    setFormError(null);
                  }
                }}
                heading="How can they reach you? (optional)"
                help="Providers always get your UB email."
                headingClassName="booking-label"
                errors={contactErrors}
                disabled={sending}
              />
              {!hasSavedContact && !isBlankContactRows(contactRows) && (
                <label className="booking-check">
                  <input
                    type="checkbox"
                    checked={saveContact}
                    disabled={sending}
                    onChange={(event) => setSaveContact(event.target.checked)}
                  />
                  <span>Save to my account</span>
                </label>
              )}
              <p className="booking-help">
                They use {describeContactTypes(contactTypes)}.
              </p>
            </div>

            {/* 6. Summary and submit */}
            <div className="booking-footer">
              {date && (
                <p className="booking-summary">
                  {slot
                    ? `${longLabel(date)} at ${slot.label}`
                    : longLabel(date)}
                </p>
              )}
              <p className="booking-muted booking-pay">
                Pay your provider directly at the appointment.
                {accepts && ` They take: ${accepts}.`}
              </p>
              <p className="booking-error" role="alert" aria-live="assertive">
                {formError}
              </p>
              <button
                type="submit"
                className="booking-button booking-submit"
                disabled={sending}
              >
                {sending ? "Sending…" : "Request booking"}
              </button>
              <p className="booking-muted booking-payment-note">
                After they accept, you'll get their contact info. You can also
                reach them at their UB email.
              </p>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
