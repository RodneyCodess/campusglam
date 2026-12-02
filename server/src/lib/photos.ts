import { randomUUID } from "node:crypto";

// Photo rules shared by service photos, provider profile photos and
// account photos.

// Allowed types and the file extension each one is stored with.
export const PHOTO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export type PhotoContentType = keyof typeof PHOTO_TYPES;

export const PHOTO_CONTENT_TYPES = Object.keys(PHOTO_TYPES) as [
  PhotoContentType,
  ...PhotoContentType[],
];

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const UPLOAD_EXPIRES_SECONDS = 5 * 60; // the upload form works for 5 minutes
export const MAX_SERVICE_IMAGES = 6;

// Where each kind of photo is stored. Every key the server hands out starts
// with one of these, so a confirm request can only point at its own folder.
export function servicePhotoPrefix(serviceId: number) {
  return `services/${serviceId}/`;
}

export function providerPhotoPrefix(providerId: number) {
  return `providers/${providerId}/`;
}

export function userPhotoPrefix(userId: number) {
  return `users/${userId}/`;
}

// A fresh key like "services/12/3f2a...c1.jpg". The random part means
// nobody can guess another photo's address or overwrite it.
export function newPhotoKey(prefix: string, contentType: PhotoContentType) {
  return `${prefix}${randomUUID()}.${PHOTO_TYPES[contentType]}`;
}

const KEY_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

// Checks a key sent back by the client: it must be exactly
// <prefix><uuid>.<ext>, the shape newPhotoKey makes. Returns the content
// type its extension stands for, or null if it doesn't fit.
export function photoKeyType(
  key: string,
  prefix: string,
): PhotoContentType | null {
  if (!key.startsWith(prefix)) return null;
  const match = KEY_NAME.exec(key.slice(prefix.length));
  if (!match) return null;
  const extension = match[1];
  return (Object.keys(PHOTO_TYPES) as PhotoContentType[]).find(
    (type) => PHOTO_TYPES[type] === extension,
  )!;
}

// What a file really is, from its first bytes ("magic numbers"), whatever
// its name or Content-Type claim. null if it's none of our types.
export function detectPhotoType(bytes: Uint8Array): PhotoContentType | null {
  const starts = (...expected: number[]) =>
    expected.every((value, index) => bytes[index] === value);
  const ascii = (from: number, text: string) =>
    Buffer.from(bytes.subarray(from, from + text.length)).toString("latin1") ===
    text;

  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return "image/png";
  }
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  return null;
}
