import { useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useApi } from "../hooks/useApi";
import { initials } from "../lib/format";
import {
  PHOTO_ACCEPT,
  asPhotoApiError,
  photoErrorMessage,
  uploadPhoto,
} from "../lib/photos";
import "../styles/profile-photo.css";
import type { MyProviderProfile } from "../types/provider";
import ConfirmDialog from "./ConfirmDialog";

const MAX_WIDTH = 800;

interface ProfilePhotoProps {
  profile: MyProviderProfile;
  // Gets the updated profile after an upload or removal.
  onProfileChange: (profile: MyProviderProfile) => void;
}

// The provider's profile photo, with Upload/Change and Remove.
export default function ProfilePhoto({
  profile,
  onProfileChange,
}: ProfilePhotoProps) {
  const api = useApi();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [photoFailed, setPhotoFailed] = useState<string | null>(null);
  const name = profile.business_name || "Your business";
  const showPhoto = profile.photo_url && photoFailed !== profile.photo_url;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      onProfileChange(
        await uploadPhoto<MyProviderProfile>(api, file, {
          uploadPath: "/api/providers/me/photo/upload",
          confirmPath: "/api/providers/me/photo",
          maxWidth: MAX_WIDTH,
        }),
      );
    } catch (err) {
      setError(photoErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    try {
      onProfileChange(
        await api<MyProviderProfile>("/api/providers/me/photo", {
          method: "DELETE",
        }),
      );
    } catch (err) {
      throw asPhotoApiError(err);
    }
  }

  return (
    <section className="pphoto" aria-labelledby={`${inputId}-title`}>
      {showPhoto ? (
        <img
          className="pphoto-avatar"
          src={profile.photo_url ?? undefined}
          alt="Your profile photo"
          onError={() => setPhotoFailed(profile.photo_url)}
        />
      ) : (
        <span className="pphoto-avatar pphoto-monogram" aria-hidden="true">
          {initials(name)}
        </span>
      )}

      <div className="pphoto-text">
        <h3 id={`${inputId}-title`} className="pphoto-title">
          Profile photo
        </h3>
        <p className="pphoto-help">
          JPEG, PNG or WebP. Location data is removed before upload.
        </p>
        <div className="pphoto-actions">
          <label
            htmlFor={inputId}
            className={`pphoto-button${uploading ? " pphoto-button--busy" : ""}`}
          >
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={PHOTO_ACCEPT}
              className="pphoto-visually-hidden"
              onChange={(event) => void handleFile(event)}
              disabled={uploading}
              aria-describedby={error ? `${inputId}-error` : undefined}
            />
            {uploading
              ? "Uploading…"
              : profile.photo_url
                ? "Change photo"
                : "Upload photo"}
          </label>
          {profile.photo_url && (
            <button
              type="button"
              className="pphoto-remove"
              onClick={() => setRemoving(true)}
              disabled={uploading}
            >
              Remove
            </button>
          )}
        </div>
        <span className="pphoto-visually-hidden" role="status">
          {uploading ? "Uploading photo" : ""}
        </span>
        {error && (
          <p id={`${inputId}-error`} className="pphoto-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {removing && (
        <ConfirmDialog
          title="Remove your profile photo?"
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
