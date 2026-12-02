import { useClerk } from "@clerk/react-router";
import { useId, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { errorMessage } from "../api/client";
import { reopenMyBusiness } from "../api/providers";
import {
  ACCOUNT_PHOTO_PATHS,
  deleteMyAccount,
  removeMyPhoto,
  updateMyContacts,
} from "../api/users";
import Avatar from "../components/Avatar";
import ConfirmDialog from "../components/ConfirmDialog";
import ContactRows from "../components/ContactRows";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";
import {
  checkContactRows,
  type ContactRowErrors,
  type ContactRowsValue,
  contactRowsFrom,
} from "../lib/contact";
import {
  asPhotoApiError,
  PHOTO_ACCEPT,
  photoErrorMessage,
  PROFILE_PHOTO_MAX_WIDTH,
  uploadPhoto,
} from "../lib/photos";
import "../styles/account.css";
import type { User } from "../types/user";

// Where to land after deleting: the landing page shows a short message.
export const ACCOUNT_DELETED_URL = "/?account=deleted";

// /account: photo, how providers reach you, and Delete my account.
// Delete works even when the account row is already marked deleted (a
// retry after the server couldn't finish), since it doesn't need `user`.
export default function AccountPage() {
  const api = useApi();
  const { signOut } = useClerk();
  const { user } = useCurrentUser();
  const [deleting, setDeleting] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);

  // Throws on failure, so ConfirmDialog shows the error and stays open
  // (trying again is safe).
  async function deleteAccount() {
    await deleteMyAccount(api);
    try {
      // The Clerk user is already gone, so this can fail. That's fine.
      await signOut({ redirectUrl: ACCOUNT_DELETED_URL });
    } catch {
      // Already signed out.
    }
    // A full page load clears everything the app held in memory.
    window.location.replace(ACCOUNT_DELETED_URL);
  }

  return (
    <div className="account">
      <h1 className="account-title">Account</h1>
      {user?.email && <p className="account-email">{user.email}</p>}

      {user?.business_closed && (
        <ClosedBusinessBox reopenBy={user.business_closed.reopen_by} />
      )}

      {user && <PhotoSection user={user} />}
      {user && <ContactSection key={user.id} user={user} />}

      <section className="account-danger" aria-labelledby="account-delete">
        <h2 id="account-delete" className="account-danger-title">
          Delete my account
        </h2>
        <p className="account-danger-text">This can't be undone.</p>
        <button
          ref={deleteButton}
          type="button"
          className="account-danger-button"
          onClick={() => setDeleting(true)}
        >
          Delete my account
        </button>
      </section>

      {deleting && (
        <ConfirmDialog
          title="Delete your account?"
          confirmLabel="Delete account"
          cancelLabel="Keep my account"
          confirmWord="DELETE"
          danger
          onConfirm={deleteAccount}
          onClose={() => {
            setDeleting(false);
            deleteButton.current?.focus();
          }}
        >
          <ul className="account-list">
            <li>Your upcoming bookings are cancelled.</li>
            {user?.is_provider && (
              <li>Your business, services and photos are removed.</li>
            )}
            <li>Past bookings and reviews stay, as "Deleted user".</li>
            <li>You can't undo this.</li>
          </ul>
        </ConfirmDialog>
      )}
    </div>
  );
}

// Upload, change or remove the account photo. Initials show without one.
function PhotoSection({ user }: { user: User }) {
  const api = useApi();
  const { replaceUser } = useCurrentUser();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = user.full_name.trim() || user.email || "You";

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    try {
      replaceUser(
        await uploadPhoto<User>(api, file, {
          ...ACCOUNT_PHOTO_PATHS,
          maxWidth: PROFILE_PHOTO_MAX_WIDTH,
        }),
      );
    } catch (err) {
      // 503 becomes "Photo uploads aren't available yet."; initials stay.
      setError(photoErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    try {
      replaceUser(await removeMyPhoto(api));
    } catch (err) {
      throw asPhotoApiError(err);
    }
  }

  return (
    <section className="account-section" aria-labelledby={`${inputId}-title`}>
      <h2 id={`${inputId}-title`} className="account-section-title">
        Photo
      </h2>
      <div className="account-photo">
        <Avatar name={name} photoUrl={user.photo_url} size="lg" />
        <div className="account-photo-actions">
          <label
            htmlFor={inputId}
            className={`account-button${uploading ? " account-button--busy" : ""}`}
          >
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={PHOTO_ACCEPT}
              className="account-visually-hidden"
              onChange={(event) => void handleFile(event)}
              disabled={uploading}
              aria-describedby={error ? `${inputId}-error` : undefined}
            />
            {uploading
              ? "Uploading…"
              : user.photo_url
                ? "Change photo"
                : "Upload photo"}
          </label>
          {user.photo_url && (
            <button
              type="button"
              className="account-link-button"
              onClick={() => setRemoving(true)}
              disabled={uploading}
            >
              Remove
            </button>
          )}
        </div>
      </div>
      <span className="account-visually-hidden" role="status">
        {uploading ? "Uploading photo" : ""}
      </span>
      {error && (
        <p id={`${inputId}-error`} className="account-error" role="alert">
          {error}
        </p>
      )}

      {removing && (
        <ConfirmDialog
          title="Remove your photo?"
          confirmLabel="Remove photo"
          cancelLabel="Keep it"
          onConfirm={removePhoto}
          onClose={() => {
            setRemoving(false);
            inputRef.current?.focus();
          }}
        >
          <p>Your initials show in its place.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

// "How providers reach you": optional contacts (the shared three rows),
// used to prefill the booking dialog. Bookings already made keep the
// contacts they were made with.
function ContactSection({ user }: { user: User }) {
  const api = useApi();
  const { replaceUser } = useCurrentUser();
  const [rows, setRows] = useState<ContactRowsValue>(() =>
    contactRowsFrom(user.contact_methods),
  );
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ContactRowErrors>({});
  const [saved, setSaved] = useState(false);
  const savingRef = useRef(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (savingRef.current) return;
    const checked = checkContactRows(rows);
    if (checked.errors) {
      setErrors(checked.errors);
      setSaved(false);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setErrors({});
    setSaved(false);
    try {
      const updated = await updateMyContacts(api, checked.contacts);
      replaceUser(updated);
      setRows(contactRowsFrom(updated.contact_methods));
      setSaved(true);
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="account-section">
      <form className="account-contact" onSubmit={handleSubmit} noValidate>
        <ContactRows
          value={rows}
          heading="How providers reach you"
          headingClassName="account-section-title account-contact-heading"
          help="Providers always get your UB email."
          errors={errors}
          disabled={saving}
          onChange={(next) => {
            setRows(next);
            setSaved(false);
          }}
        />
        <div className="account-contact-actions">
          <button type="submit" className="account-primary" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
          <span className="account-saved" role="status">
            {saved ? "Saved." : ""}
          </span>
        </div>
      </form>
    </section>
  );
}

// "Mon, Dec 9" and whole days left (rounded up, never below 0).
function reopenText(reopenBy: string, now = Date.now()) {
  const deadline = new Date(reopenBy);
  if (Number.isNaN(deadline.getTime())) return null;
  const date = deadline.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const days = Math.max(
    0,
    Math.ceil((deadline.getTime() - now) / (24 * 60 * 60 * 1000)),
  );
  return { date, days };
}

// Shown while the user's business is shut down: reopen it within the
// window, or it's deleted for good. Reopening brings the Dashboard back.
function ClosedBusinessBox({ reopenBy }: { reopenBy: string }) {
  const api = useApi();
  const { refresh } = useCurrentUser();
  const titleId = useId();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);
  const when = reopenText(reopenBy);

  async function reopen() {
    if (runningRef.current) return;
    runningRef.current = true;
    setWorking(true);
    setError(null);
    try {
      await reopenMyBusiness(api);
    } catch (err) {
      setError(errorMessage(err));
    }
    // Success: business_closed clears and the Dashboard link returns.
    // Too late (410): is_provider turns false. Either way, reload the row.
    await refresh();
    runningRef.current = false;
    setWorking(false);
  }

  return (
    <section className="account-closed" aria-labelledby={titleId}>
      <h2 id={titleId} className="account-closed-title">
        Your business is closed
      </h2>
      <p className="account-closed-text">
        {when
          ? `Reopen by ${when.date} (${when.days} ${when.days === 1 ? "day" : "days"} left). `
          : ""}
        After that, your business profile is deleted permanently.
      </p>
      <button
        type="button"
        className="account-primary"
        onClick={() => void reopen()}
        disabled={working}
      >
        {working ? "Reopening…" : "Reopen my business"}
      </button>
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
