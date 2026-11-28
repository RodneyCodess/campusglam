import type { NextFunction, Request, Response } from "express";
import { replaceProviderPhoto } from "../db/providers";
import { newPhotoKey, photoKeyType, providerPhotoPrefix } from "../lib/photos";
import {
  checkUploadedPhoto,
  createPhotoUpload,
  deleteStoredPhoto,
} from "../lib/storage";
import { confirmPhotoSchema, photoUploadSchema } from "../validation/photos";
import { sendValidationError } from "../validation/respond";

// The signed-in provider's own profile photo. One photo at a time, same
// two-step upload as service photos. req.provider comes from requireProvider.

// POST /api/providers/me/photo/upload
export async function createProviderPhotoUpload(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = photoUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const key = newPhotoKey(
      providerPhotoPrefix(req.provider!.id),
      parsed.data.content_type,
    );
    res.json(await createPhotoUpload(key, parsed.data.content_type));
  } catch (err) {
    next(err);
  }
}

// POST /api/providers/me/photo
// Checks the uploaded file and makes it the profile photo. The previous
// photo's file is deleted after the database change is saved.
export async function confirmProviderPhoto(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = confirmPhotoSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const providerId = req.provider!.id;
    const { key } = parsed.data;
    const type = photoKeyType(key, providerPhotoPrefix(providerId));
    if (!type) {
      res.status(400).json({
        error: "That key wasn't issued for your profile photo.",
      });
      return;
    }

    const problem = await checkUploadedPhoto(key, type);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }

    const { profile, previous } = await replaceProviderPhoto(providerId, key);
    // Confirming the same key twice keeps the file.
    if (previous !== key) {
      await deleteStoredPhoto(previous);
    }
    res.json(profile);
  } catch (err) {
    next(err);
  }
}

// DELETE /api/providers/me/photo
// Removes the profile photo (photo_url becomes null) and its file. Fine to
// call when there's no photo.
export async function removeProviderPhoto(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { profile, previous } = await replaceProviderPhoto(
      req.provider!.id,
      null,
    );
    await deleteStoredPhoto(previous);
    res.json(profile);
  } catch (err) {
    next(err);
  }
}
