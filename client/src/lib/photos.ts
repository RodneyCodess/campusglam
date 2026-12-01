// Photo uploads: the 3-step flow from docs/api.md ("Photo uploads").
import { ApiError } from "../api/client";
import type { Api } from "../hooks/useApi";
import type { PhotoUpload } from "../types/provider";

const MAX_BYTES = 5 * 1024 * 1024; // server and storage limit

export const PHOTO_UPLOADS_UNAVAILABLE = "Photo uploads aren't available yet.";

// Accepted by the file picker. Anything the browser can draw works, since
// preparePhoto re-encodes it as JPEG.
export const PHOTO_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif";

// Returns a new JPEG with no metadata (no EXIF, so no GPS location), at most
// `maxWidth` pixels wide. Never upload the original file: photos are public
// and skip our server.
export async function preparePhoto(
  file: File,
  maxWidth: number,
): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    // "from-image" applies the EXIF rotation before it's thrown away, so
    // portrait phone photos don't end up sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't read that image. Try a JPEG, PNG or WebP photo.");
  }
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Couldn't read that image. Try a JPEG, PNG or WebP photo.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("Couldn't read that image. Try another photo.")),
      "image/jpeg",
      0.85,
    ),
  );
}

// Runs all three steps and returns the server's answer to step 3.
//   uploadPath:  step 1, e.g. /api/services/3/images/upload
//   confirmPath: step 3, e.g. /api/services/3/images
export async function uploadPhoto<T>(
  api: Api,
  file: File,
  {
    uploadPath,
    confirmPath,
    maxWidth,
  }: {
    uploadPath: string;
    confirmPath: string;
    maxWidth: number;
  },
): Promise<T> {
  const photo = await preparePhoto(file, maxWidth);
  if (photo.size > MAX_BYTES) {
    throw new Error("Photo must be 5 MB or smaller.");
  }

  // 1. Ask our server for a signed upload form.
  const { upload, key } = await api<PhotoUpload>(uploadPath, {
    method: "POST",
    body: { content_type: photo.type, size: photo.size },
  });

  // 2. Send the file straight to storage: every field unchanged, file last.
  // Plain fetch, so storage never sees our Authorization header.
  const form = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) {
    form.append(name, value);
  }
  form.append("file", photo);
  let stored: Response;
  try {
    stored = await fetch(upload.url, { method: "POST", body: form });
  } catch {
    throw new Error("Upload failed. Check your connection and try again.");
  }
  if (!stored.ok) {
    throw new Error("Upload failed. Try a smaller JPEG, PNG or WebP.");
  }

  // 3. Confirm, which checks the file and saves it.
  return api<T>(confirmPath, { method: "POST", body: { key } });
}

// The message to show for a failed upload or delete. 503 means storage
// isn't set up on this server.
export function photoErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503) return PHOTO_UPLOADS_UNAVAILABLE;
    return err.details.length > 0 ? err.details.join(" ") : err.message;
  }
  if (err instanceof Error) return err.message;
  return "Something went wrong. Try again.";
}

// For errors shown by ConfirmDialog (which shows ApiError messages): swaps
// the 503 text for PHOTO_UPLOADS_UNAVAILABLE.
export function asPhotoApiError(err: unknown): unknown {
  if (err instanceof ApiError && err.status === 503) {
    return new ApiError(503, PHOTO_UPLOADS_UNAVAILABLE);
  }
  return err;
}
