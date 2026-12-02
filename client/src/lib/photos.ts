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

// Profile photos: how wide they're stored, and the endpoints for steps 1
// and 3 (docs/api.md, "Profile photo").
export const PROFILE_PHOTO_MAX_WIDTH = 800;
export const PROFILE_PHOTO_PATHS = {
  uploadPath: "/api/providers/me/photo/upload",
  confirmPath: "/api/providers/me/photo",
};

// A quick check on the chosen file, before trying to read it. Some phones
// give HEIC photos no type at all; those are left to preparePhoto, which
// fails with a clear message if the browser can't read them.
export function photoTypeError(file: File): string | null {
  if (file.type === "" || PHOTO_ACCEPT.split(",").includes(file.type)) {
    return null;
  }
  return "That file type isn't supported. Choose a JPEG, PNG or WebP photo.";
}

// The 5 MB rule applies to the photo we upload (after preparePhoto), the
// same as on the server.
export function checkPhotoSize(photo: Blob): void {
  if (photo.size > MAX_BYTES) {
    throw new Error("Photo must be 5 MB or smaller.");
  }
}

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

interface UploadPaths {
  uploadPath: string;
  confirmPath: string;
}

// Prepares the file (no metadata), then runs all three steps and returns
// the server's answer to step 3.
//   uploadPath:  step 1, e.g. /api/services/3/images/upload
//   confirmPath: step 3, e.g. /api/services/3/images
export async function uploadPhoto<T>(
  api: Api,
  file: File,
  { maxWidth, ...paths }: UploadPaths & { maxWidth: number },
): Promise<T> {
  const photo = await preparePhoto(file, maxWidth);
  return uploadPreparedPhoto<T>(api, photo, paths);
}

// The three steps for a photo that already went through preparePhoto. Only
// ever pass preparePhoto's result here, never an original file.
export async function uploadPreparedPhoto<T>(
  api: Api,
  photo: Blob,
  { uploadPath, confirmPath }: UploadPaths,
): Promise<T> {
  checkPhotoSize(photo);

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
