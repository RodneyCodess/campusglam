import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import type { NextFunction, Request, Response } from "express";
import { env } from "../env";
import {
  detectPhotoType,
  MAX_PHOTO_BYTES,
  type PhotoContentType,
  UPLOAD_EXPIRES_SECONDS,
} from "./photos";

// Talks to S3 (or SeaweedFS locally; same API). Photos never pass through
// our server: we sign a short-lived upload form, the browser sends the file
// straight to storage, and we only check the result afterwards.

const config = env.storage;

// Credentials come from the AWS SDK's usual places: AWS_ACCESS_KEY_ID and
// AWS_SECRET_ACCESS_KEY locally, the App Runner instance role on AWS.
const client = config
  ? new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      // Local storage serves buckets at http://host/<bucket>/ rather than
      // AWS's http://<bucket>.host/.
      forcePathStyle: Boolean(config.endpoint),
    })
  : null;

// Put on the photo routes: answers 503 when storage isn't configured (only
// possible in development; production refuses to start without it).
export function requireStorage(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!client) {
    res.status(503).json({
      error:
        "Photo uploads aren't set up on this server. Set the STORAGE_* variables (see CONTRIBUTING.md).",
    });
    return;
  }
  next();
}

function storage() {
  if (!client || !config) {
    throw new Error("Photo storage isn't configured.");
  }
  return { client, bucket: config.bucket };
}

// photo_url and image_url hold a storage key ("services/12/abc.jpg"). Older
// rows may hold a full https URL instead; those are returned unchanged.
export function photoUrl(stored: string): string | null;
export function photoUrl(stored: string | null): string | null;
export function photoUrl(stored: string | null): string | null {
  if (stored === null) return null;
  if (/^https:\/\//i.test(stored)) return stored;
  return config ? `${config.publicUrl}/${stored}` : null;
}

// A signed upload form for one file at `key`. Storage itself rejects the
// upload if the file is bigger than MAX_PHOTO_BYTES, has a different
// Content-Type, goes to another key, or arrives after the form expires.
export async function createPhotoUpload(
  key: string,
  contentType: PhotoContentType,
) {
  const { client, bucket } = storage();
  const { url, fields } = await createPresignedPost(client, {
    Bucket: bucket,
    Key: key,
    Conditions: [["content-length-range", 1, MAX_PHOTO_BYTES]],
    // Every field here must be sent exactly as given (it's in the policy).
    Fields: {
      "Content-Type": contentType,
      // Keys are never reused, so browsers can cache a photo forever.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    Expires: UPLOAD_EXPIRES_SECONDS,
  });
  return {
    upload: { url, fields },
    key,
    expires_at: new Date(
      Date.now() + UPLOAD_EXPIRES_SECONDS * 1000,
    ).toISOString(),
  };
}

function isMissing(err: unknown) {
  const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
    ?.httpStatusCode;
  // Without s3:ListBucket permission, S3 answers 403 instead of 404 for a
  // missing object, so both mean "not there".
  return status === 404 || status === 403;
}

export const UPLOAD_NOT_FOUND =
  "We couldn't find that upload. Upload the file first, then confirm it.";
export const BAD_PHOTO_TYPE = "Photo must be a JPEG, PNG or WebP image.";
export const PHOTO_TOO_LARGE = "Photo must be 5 MB or smaller.";

// After the browser says "uploaded", check the file really is in storage
// and really is what it claims: size, Content-Type, and its first bytes.
// Returns an error message, or null if it's fine. A file that fails is
// deleted so it doesn't linger in a public folder.
export async function checkUploadedPhoto(
  key: string,
  expectedType: PhotoContentType,
): Promise<string | null> {
  const { client, bucket } = storage();

  let size: number;
  let contentType: string | undefined;
  try {
    const head = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
    );
    size = head.ContentLength ?? 0;
    contentType = head.ContentType;
  } catch (err) {
    if (isMissing(err)) return UPLOAD_NOT_FOUND;
    throw err;
  }

  let problem: string | null = null;
  if (size < 1 || size > MAX_PHOTO_BYTES) {
    problem = PHOTO_TOO_LARGE;
  } else if (contentType !== expectedType) {
    problem = BAD_PHOTO_TYPE;
  } else {
    // Only the first 16 bytes: enough to recognize the format.
    const start = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-15" }),
    );
    const bytes = await start.Body!.transformToByteArray();
    if (detectPhotoType(bytes) !== expectedType) {
      problem = BAD_PHOTO_TYPE;
    }
  }

  if (problem) {
    await deleteStoredPhoto(key);
  }
  return problem;
}

// Deletes a stored photo. Never throws: a leftover file is harmless, so a
// storage hiccup shouldn't fail the request that already changed the
// database. Full URLs (old data) aren't ours to delete and are skipped.
export async function deleteStoredPhoto(stored: string | null) {
  if (!stored || /^https:\/\//i.test(stored) || !client || !config) return;
  try {
    await client.send(
      new DeleteObjectCommand({ Bucket: config.bucket, Key: stored }),
    );
  } catch (err) {
    console.error(`Couldn't delete stored photo ${stored}:`, err);
  }
}
