import { useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useApi } from "../hooks/useApi";
import {
  PHOTO_ACCEPT,
  asPhotoApiError,
  photoErrorMessage,
  uploadPhoto,
} from "../lib/photos";
import type { MyService, ServiceImage } from "../types/provider";
import ConfirmDialog from "./ConfirmDialog";

const MAX_PHOTOS = 6; // server limit
const MAX_WIDTH = 1600;

interface ServicePhotosProps {
  service: MyService;
  onImagesChange: (images: ServiceImage[]) => void;
}

// A service's photos (cover first) with Add photo and Delete.
export default function ServicePhotos({
  service,
  onImagesChange,
}: ServicePhotosProps) {
  const api = useApi();
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ServiceImage | null>(null);
  const addLabel = useRef<HTMLInputElement>(null);
  const images = service.images;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear it so picking the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const image = await uploadPhoto<ServiceImage>(api, file, {
        uploadPath: `/api/services/${service.id}/images/upload`,
        confirmPath: `/api/services/${service.id}/images`,
        maxWidth: MAX_WIDTH,
      });
      onImagesChange([...images, image]);
    } catch (err) {
      setError(photoErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function deletePhoto(image: ServiceImage) {
    try {
      await api(`/api/services/${service.id}/images/${image.id}`, {
        method: "DELETE",
      });
    } catch (err) {
      throw asPhotoApiError(err);
    }
    onImagesChange(images.filter((other) => other.id !== image.id));
  }

  return (
    <div className="svc-photos-block">
      {images.length > 0 && (
        <ul className="svc-photos" aria-label={`Photos of ${service.title}`}>
          {images.map((image, index) => (
            <li key={image.id} className="svc-photo">
              <img
                src={image.url}
                alt={`${service.title}, photo ${index + 1}${index === 0 ? " (cover)" : ""}`}
                loading="lazy"
              />
              <button
                type="button"
                className="svc-photo-delete"
                onClick={() => setDeleting(image)}
                aria-label={`Delete photo ${index + 1} of ${service.title}`}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {images.length < MAX_PHOTOS && (
        <label
          htmlFor={inputId}
          className={`svc-photo-add${uploading ? " svc-photo-add--busy" : ""}`}
        >
          <input
            ref={addLabel}
            id={inputId}
            type="file"
            accept={PHOTO_ACCEPT}
            className="svc-visually-hidden"
            onChange={(event) => void handleFile(event)}
            disabled={uploading}
            aria-describedby={error ? `${inputId}-error` : undefined}
          />
          {uploading
            ? "Uploading…"
            : images.length === 0
              ? `+ Add photos of ${service.title}`
              : `+ Add photo (${images.length}/${MAX_PHOTOS})`}
        </label>
      )}
      <span className="svc-visually-hidden" role="status">
        {uploading ? "Uploading photo" : ""}
      </span>
      {error && (
        <p id={`${inputId}-error`} className="svc-form-error" role="alert">
          {error}
        </p>
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this photo?"
          confirmLabel="Delete photo"
          cancelLabel="Keep it"
          onConfirm={() => deletePhoto(deleting)}
          onClose={() => {
            setDeleting(null);
            addLabel.current?.focus();
          }}
        >
          <p>
            It comes off <strong>{service.title}</strong> on your profile.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
