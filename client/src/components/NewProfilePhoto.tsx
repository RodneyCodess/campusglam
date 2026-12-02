import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { initials } from "../lib/format";
import {
  PHOTO_ACCEPT,
  PROFILE_PHOTO_MAX_WIDTH,
  checkPhotoSize,
  photoTypeError,
  preparePhoto,
} from "../lib/photos";
import "../styles/profile-photo.css";

// Short messages for this step. The same rules as lib/photos.ts.
const WRONG_TYPE = "Use a JPG or PNG.";
const TOO_BIG = "Photo is too big.";

interface NewProfilePhotoProps {
  // Shown as initials until a photo is chosen.
  name: string;
  // The chosen photo, already through preparePhoto (no location data).
  photo: Blob | null;
  onChange: (photo: Blob | null) => void;
  // True while a chosen file is being read, so the form can wait for it.
  onBusyChange: (busy: boolean) => void;
  // True while the page uploads the photo after creating the profile.
  uploading: boolean;
  disabled: boolean;
}

// "Become a provider": an optional profile photo picked before the profile
// exists. Nothing is uploaded here. The photo is cleaned right away (same
// preparePhoto as the dashboard, so the preview and the upload never carry
// location data) and kept in the browser; the page uploads it once
// POST /api/providers succeeds.
export default function NewProfilePhoto({
  name,
  photo,
  onChange,
  onBusyChange,
  uploading,
  disabled,
}: NewProfilePhotoProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const busy = preparing || uploading || disabled;

  // One object URL per photo, freed when the photo changes or goes away.
  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared so choosing the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;
    setError(null);

    if (photoTypeError(file)) {
      setError(WRONG_TYPE);
      return;
    }

    setPreparing(true);
    onBusyChange(true);
    try {
      let prepared: Blob;
      try {
        prepared = await preparePhoto(file, PROFILE_PHOTO_MAX_WIDTH);
      } catch {
        // The browser couldn't read it (e.g. HEIC outside Safari).
        setError(WRONG_TYPE);
        return;
      }
      try {
        checkPhotoSize(prepared);
      } catch {
        setError(TOO_BIG);
        return;
      }
      onChange(prepared);
    } finally {
      setPreparing(false);
      onBusyChange(false);
    }
  }

  function remove() {
    onChange(null);
    setError(null);
    // The Remove button is about to disappear; keep focus on the picker.
    inputRef.current?.focus();
  }

  const errorId = `${inputId}-error`;
  const helpId = `${inputId}-help`;

  return (
    <section
      className="pphoto pphoto--new"
      aria-labelledby={`${inputId}-title`}
    >
      {previewUrl ? (
        <img className="pphoto-avatar" src={previewUrl} alt="Your photo" />
      ) : (
        <span className="pphoto-avatar pphoto-monogram" aria-hidden="true">
          {initials(name)}
        </span>
      )}

      <div className="pphoto-text">
        <h2 id={`${inputId}-title`} className="pphoto-title">
          Profile photo (optional)
        </h2>
        <p id={helpId} className="pphoto-help">
          JPG or PNG.
        </p>
        <div className="pphoto-actions">
          <label
            htmlFor={inputId}
            className={`pphoto-button${busy ? " pphoto-button--busy" : ""}`}
          >
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={PHOTO_ACCEPT}
              className="pphoto-visually-hidden"
              onChange={(event) => void handleFile(event)}
              disabled={busy}
              aria-describedby={error ? `${helpId} ${errorId}` : helpId}
              aria-invalid={error ? true : undefined}
            />
            {uploading
              ? "Uploading…"
              : preparing
                ? "Preparing…"
                : "Choose photo"}
          </label>
          {photo && (
            <button
              type="button"
              className="pphoto-remove"
              onClick={remove}
              disabled={busy}
            >
              Remove
            </button>
          )}
        </div>
        <span className="pphoto-visually-hidden" role="status">
          {uploading ? "Uploading…" : preparing ? "Preparing…" : ""}
        </span>
        {error && (
          <p id={errorId} className="pphoto-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
