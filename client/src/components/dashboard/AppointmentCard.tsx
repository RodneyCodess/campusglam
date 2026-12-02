import { useId, useRef, useState } from "react";
import { errorMessage } from "../../api/client";
import type { AppointmentAction } from "../../api/appointments";
import Avatar from "../Avatar";
import ConfirmDialog from "../ConfirmDialog";
import { ReachBox } from "../ContactDisplay";
import {
  PROVIDER_LOCATION_LABELS,
  PROVIDER_STATUS_LABELS,
  hasEnded,
  hasStarted,
} from "../../lib/appointments";
import { formatPrice, formatTimeRange } from "../../lib/format";
import type { IncomingAppointment } from "../../types/provider";

export type OnAct = (
  item: IncomingAppointment,
  action: AppointmentAction,
) => Promise<void>;

function clientName(item: IncomingAppointment) {
  if (item.client.is_deleted) return "Deleted user";
  return item.client.full_name?.trim() || "Client";
}

// One appointment: student, service and time up front; price, place,
// notes, contact, the student's photo and the less common actions behind
// "View details".
// `kind` picks the actions: "request" (Accept/Decline) or "schedule"
// (Mark complete, and Cancel in the details).
export default function AppointmentCard({
  item,
  kind,
  onAct,
}: {
  item: IncomingAppointment;
  kind: "request" | "schedule";
  onAct: OnAct;
}) {
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState<AppointmentAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const runningRef = useRef(false);
  const cancelButton = useRef<HTMLButtonElement>(null);

  const name = clientName(item);
  const started = hasStarted(item);
  const ended = hasEnded(item);
  const isConfirmed = item.status === "confirmed";
  const label = `${item.service.title} for ${name}`;

  async function run(action: AppointmentAction) {
    if (runningRef.current) return;
    runningRef.current = true;
    setWorking(action);
    setError(null);
    try {
      await onAct(item, action);
    } catch (err) {
      setError(errorMessage(err));
      setWorking(null);
    } finally {
      runningRef.current = false;
    }
  }

  return (
    <li className="dash-card">
      <div className="dash-card-head">
        <div className="dash-card-main">
          <p className="dash-card-client">{name}</p>
          <h3 className="dash-card-title">{item.service.title}</h3>
          <p className="dash-card-when">
            <time dateTime={item.start_at}>
              {formatTimeRange(item.start_at, item.end_at)}
            </time>
            {kind === "schedule" && (
              <span className={`dash-status dash-status--${item.status}`}>
                {PROVIDER_STATUS_LABELS[item.status]}
              </span>
            )}
          </p>
          {item.status === "cancelled" && item.cancel_reason && (
            <p className="dash-card-reason">{item.cancel_reason}</p>
          )}
        </div>
      </div>

      <div className="dash-card-actions">
        {kind === "request" &&
          (started ? (
            <p className="dash-card-note">This time has passed.</p>
          ) : (
            <button
              type="button"
              className="dash-button"
              onClick={() => void run("accept")}
              disabled={working !== null}
              aria-label={`Accept ${label}`}
            >
              {working === "accept" ? "Accepting…" : "Accept"}
            </button>
          ))}
        {kind === "request" && (
          <button
            type="button"
            className="dash-button dash-button--outline"
            onClick={() => void run("decline")}
            disabled={working !== null}
            aria-label={`Decline ${label}`}
          >
            {working === "decline" ? "Declining…" : "Decline"}
          </button>
        )}
        {/* The server allows it once the appointment has started. */}
        {kind === "schedule" && isConfirmed && started && (
          <button
            type="button"
            className="dash-button"
            onClick={() => void run("complete")}
            disabled={working !== null}
            aria-label={`Mark ${label} complete`}
          >
            {working === "complete" ? "Saving…" : "Mark complete"}
          </button>
        )}
        {kind === "schedule" && isConfirmed && started && !ended && (
          <p className="dash-card-note">In progress</p>
        )}
        <button
          type="button"
          className="dash-details-toggle"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Hide details" : "View details"}
          <span className="dash-visually-hidden"> for {label}</span>
        </button>
        {error && (
          <p className="dash-error dash-card-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div id={detailsId} className="dash-details" hidden={!open}>
        <div className="dash-details-photo">
          <Avatar
            name={name}
            photoUrl={item.client.is_deleted ? null : item.client.photo_url}
            size="md"
          />
        </div>
        <dl className="dash-details-list">
          <div>
            <dt>Price</dt>
            <dd>{formatPrice(item.price)}</dd>
          </div>
          <div>
            <dt>Where</dt>
            <dd>
              {PROVIDER_LOCATION_LABELS[item.location_type]}
              {item.location_details ? ` · ${item.location_details}` : ""}
            </dd>
          </div>
          {item.client_notes && (
            <div>
              <dt>Notes</dt>
              <dd className="dash-details-notes">{item.client_notes}</dd>
            </div>
          )}
        </dl>
        {/* On every card, any status. A deleted student's contact and
            email are gone (the API sends null), so there's nothing to show. */}
        {!item.client.is_deleted && (
          <ReachBox
            title="Reach your client"
            contacts={item.client.contacts ?? []}
            email={item.client.email}
            noContactText="No contact given. Use their UB email."
            noEmailText="No email on file"
          />
        )}
        {kind === "schedule" && isConfirmed && !started && (
          <div className="dash-details-actions">
            <button
              ref={cancelButton}
              type="button"
              className="dash-button dash-button--outline"
              onClick={() => setConfirming(true)}
              aria-label={`Cancel ${label}`}
            >
              Cancel appointment
            </button>
          </div>
        )}
      </div>

      {confirming && (
        <ConfirmDialog
          title="Cancel this appointment?"
          confirmLabel="Cancel appointment"
          cancelLabel="Keep it"
          onConfirm={() => onAct(item, "cancel")}
          onClose={() => {
            setConfirming(false);
            cancelButton.current?.focus();
          }}
        >
          <p>
            <strong>{item.service.title}</strong> with {name}
          </p>
          <p>{formatTimeRange(item.start_at, item.end_at)}</p>
          <p>The time opens up for other clients to book.</p>
        </ConfirmDialog>
      )}
    </li>
  );
}
