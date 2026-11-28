import { z } from "zod";
import { MAX_PHOTO_BYTES, PHOTO_CONTENT_TYPES } from "../lib/photos";
import { idParamSchema } from "./common";

// POST .../upload: what the browser is about to upload. Checked here so a
// wrong type or a too-big file gets a clear 400 before any upload starts;
// storage enforces the same limits again on the upload itself.
export const photoUploadSchema = z.strictObject({
  content_type: z.enum(PHOTO_CONTENT_TYPES, {
    error: `content_type must be one of: ${PHOTO_CONTENT_TYPES.join(", ")}`,
  }),
  size: z
    .number("size must be the file size in bytes")
    .int("size must be a whole number of bytes")
    .min(1, "size must be at least 1 byte")
    .max(MAX_PHOTO_BYTES, "Photo must be 5 MB or smaller."),
});

// POST .../images and POST /api/providers/me/photo: the key the upload
// endpoint returned.
export const confirmPhotoSchema = z.strictObject({
  key: z
    .string({
      error: (issue) =>
        issue.input === undefined ? "key is required" : "key must be text",
    })
    .trim()
    .min(1, "key is required")
    .max(200, "key is too long"),
});

// :imageId in /api/services/:id/images/:imageId
export const imageIdSchema = idParamSchema("Image");
