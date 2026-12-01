import type { NextFunction, Request, Response } from "express";
import {
  addServiceImage,
  countServiceImages,
  deleteServiceImage,
  findOwnedServiceId,
} from "../db/serviceImages";
import {
  MAX_SERVICE_IMAGES,
  newPhotoKey,
  photoKeyType,
  servicePhotoPrefix,
} from "../lib/photos";
import {
  checkUploadedPhoto,
  createPhotoUpload,
  deleteStoredPhoto,
} from "../lib/storage";
import {
  confirmPhotoSchema,
  imageIdSchema,
  photoUploadSchema,
} from "../validation/photos";
import { sendValidationError } from "../validation/respond";
import { serviceIdSchema } from "../validation/services";

// Same message whether the service doesn't exist or belongs to someone else,
// so nobody can probe which service ids exist.
const SERVICE_NOT_FOUND = "Service not found.";
const IMAGE_NOT_FOUND = "Image not found.";
const TOO_MANY_IMAGES = `A service can have at most ${MAX_SERVICE_IMAGES} photos. Delete one first.`;

// POST /api/services/:id/images/upload
// Step 1 of 2: hands out a signed form the browser uses to send the file
// straight to storage. Nothing is saved in the database yet.
export async function createServiceImageUpload(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsedId = serviceIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      sendValidationError(res, parsedId.error);
      return;
    }
    const parsed = photoUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const serviceId = await findOwnedServiceId(parsedId.data, req.provider!.id);
    if (!serviceId) {
      res.status(404).json({ error: SERVICE_NOT_FOUND });
      return;
    }
    // An early, friendly check; the confirm step checks again for real.
    if ((await countServiceImages(serviceId)) >= MAX_SERVICE_IMAGES) {
      res.status(409).json({ error: TOO_MANY_IMAGES });
      return;
    }

    const key = newPhotoKey(
      servicePhotoPrefix(serviceId),
      parsed.data.content_type,
    );
    res.json(await createPhotoUpload(key, parsed.data.content_type));
  } catch (err) {
    next(err);
  }
}

// POST /api/services/:id/images
// Step 2 of 2: after the upload, checks the file in storage and saves it as
// the service's last photo.
export async function confirmServiceImage(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsedId = serviceIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      sendValidationError(res, parsedId.error);
      return;
    }
    const parsed = confirmPhotoSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const serviceId = await findOwnedServiceId(parsedId.data, req.provider!.id);
    if (!serviceId) {
      res.status(404).json({ error: SERVICE_NOT_FOUND });
      return;
    }

    // The key must be in this service's own folder, in the exact shape the
    // upload endpoint makes. This stops someone from claiming another
    // service's (or provider's) file as theirs.
    const { key } = parsed.data;
    const type = photoKeyType(key, servicePhotoPrefix(serviceId));
    if (!type) {
      res.status(400).json({
        error: "That key wasn't issued for this service's photos.",
      });
      return;
    }

    const problem = await checkUploadedPhoto(key, type);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }

    const result = await addServiceImage(serviceId, req.provider!.id, key);
    switch (result.status) {
      case "added":
        res.status(201).json(result.image);
        return;
      case "duplicate":
        res.status(409).json({ error: "This photo is already saved." });
        return;
      case "full":
        // Raced past the limit: the file is ours and unused, so remove it.
        await deleteStoredPhoto(key);
        res.status(409).json({ error: TOO_MANY_IMAGES });
        return;
      case "not_found":
        res.status(404).json({ error: SERVICE_NOT_FOUND });
        return;
    }
  } catch (err) {
    next(err);
  }
}

// DELETE /api/services/:id/images/:imageId
// Removes the photo's row, then its file. If deleting the file fails, the
// request still succeeds: a leftover file is harmless, while a row pointing
// at a missing file would show a broken image.
export async function removeServiceImage(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsedId = serviceIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      sendValidationError(res, parsedId.error);
      return;
    }
    const parsedImageId = imageIdSchema.safeParse(req.params.imageId);
    if (!parsedImageId.success) {
      sendValidationError(res, parsedImageId.error);
      return;
    }

    const serviceId = await findOwnedServiceId(parsedId.data, req.provider!.id);
    if (!serviceId) {
      res.status(404).json({ error: SERVICE_NOT_FOUND });
      return;
    }

    const stored = await deleteServiceImage(serviceId, parsedImageId.data);
    if (stored === undefined) {
      res.status(404).json({ error: IMAGE_NOT_FOUND });
      return;
    }
    await deleteStoredPhoto(stored);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
