import { clerkClient, getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";
import {
  deleteAccountData,
  findUserByClerkId,
  forgetClerkUser,
  insertUserIfMissing,
  isUniqueViolation,
  replaceUserPhoto,
  toUserResponse,
  updateUserContacts,
} from "../db/users";
import { newPhotoKey, photoKeyType, userPhotoPrefix } from "../lib/photos";
import {
  checkUploadedPhoto,
  createPhotoUpload,
  deleteStoredPhoto,
} from "../lib/storage";
import { ACCOUNT_DELETED } from "../middleware/requireUser";
import { confirmPhotoSchema, photoUploadSchema } from "../validation/photos";
import { deleteAccountSchema, updateMeSchema } from "../validation/users";
import { sendValidationError } from "../validation/respond";

const ALLOWED_EMAIL_DOMAIN = "@buffalo.edu";

// POST /api/users/sync
// Makes sure the signed-in Clerk user has a row in our users table.
export async function syncUser(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { userId } = getAuth(req);
    if (!userId) {
      res.status(401).json({ error: "You must be signed in." });
      return;
    }

    const clerkUser = await clerkClient.users.getUser(userId);

    const primaryEmail = clerkUser.emailAddresses.find(
      (address) => address.id === clerkUser.primaryEmailAddressId,
    );
    if (primaryEmail?.verification?.status !== "verified") {
      res.status(403).json({ error: "Your email address is not verified." });
      return;
    }

    const email = primaryEmail.emailAddress.toLowerCase();
    if (!email.endsWith(ALLOWED_EMAIL_DOMAIN)) {
      res
        .status(403)
        .json({ error: "CampusGlam is only for @buffalo.edu emails." });
      return;
    }

    const existing = await findUserByClerkId(userId);
    if (existing?.deleted_at) {
      // Deleted, but the Clerk step failed. Never bring it back. (Not 403:
      // the client treats 403 here as "not a @buffalo.edu email".)
      res.status(410).json({ error: ACCOUNT_DELETED });
      return;
    }
    if (existing) {
      res.json(await toUserResponse(existing));
      return;
    }

    const fullName = [clerkUser.firstName, clerkUser.lastName]
      .filter(Boolean)
      .join(" ");

    try {
      const user = await insertUserIfMissing({
        clerk_user_id: userId,
        full_name: fullName,
        email,
      });
      res.status(201).json(await toUserResponse(user));
    } catch (err) {
      // The clerk_user_id conflict is ignored by the insert, so a unique
      // violation here means another account already has this email.
      if (isUniqueViolation(err)) {
        res.status(409).json({
          error:
            "This email is already linked to a different CampusGlam account.",
        });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// GET /api/users/me
// requireUser has already loaded the row into req.user.
export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(await toUserResponse(req.user!));
  } catch (err) {
    next(err);
  }
}

// PATCH /api/users/me
// Body: { "contact_methods": [{type, value, label?}, ...] }. "How
// providers reach you" on the Account page; [] clears them. Bookings already made keep the
// contact they were made with.
export async function updateMe(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = updateMeSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const user = await updateUserContacts(
      req.user!.id,
      parsed.data.contact_methods,
    );
    res.json(await toUserResponse(user));
  } catch (err) {
    next(err);
  }
}

// POST /api/users/me/photo/upload
// Same two-step upload as provider photos: this signs the upload form,
// POST /api/users/me/photo confirms it.
export async function createUserPhotoUpload(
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
      userPhotoPrefix(req.user!.id),
      parsed.data.content_type,
    );
    res.json(await createPhotoUpload(key, parsed.data.content_type));
  } catch (err) {
    next(err);
  }
}

// POST /api/users/me/photo
// Checks the uploaded file and makes it the account photo. The previous
// file is deleted after the change is saved (best effort).
export async function confirmUserPhoto(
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
    const userId = req.user!.id;
    const { key } = parsed.data;
    const type = photoKeyType(key, userPhotoPrefix(userId));
    if (!type) {
      res
        .status(400)
        .json({ error: "That key wasn't issued for your account photo." });
      return;
    }
    const problem = await checkUploadedPhoto(key, type);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }
    const { user, previous } = await replaceUserPhoto(userId, key);
    if (previous !== key) {
      await deleteStoredPhoto(previous);
    }
    res.json(await toUserResponse(user));
  } catch (err) {
    next(err);
  }
}

// DELETE /api/users/me/photo
// Removes the account photo and its file. Fine to call with no photo.
export async function removeUserPhoto(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { user, previous } = await replaceUserPhoto(req.user!.id, null);
    await deleteStoredPhoto(previous);
    res.json(await toUserResponse(user));
  } catch (err) {
    next(err);
  }
}

// Clerk answers 404 when the user is already gone (e.g. a retry after
// Clerk deleted them but we didn't hear back).
function isClerkNotFound(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    err.status === 404
  );
}

// DELETE /api/users/me
// Deletes the signed-in user's own account (always req.user, never an id
// from the request). Body: { "confirm": "DELETE" }.
//   1. One transaction: cancel open bookings, remove personal data and the
//      provider profile (see deleteAccountData).
//   2. Delete photo files. Best effort, never fails the request.
//   3. Delete the Clerk user. If that fails we answer 502; the data is
//      already gone and running this again is safe.
export async function deleteMe(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = deleteAccountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const user = req.user!;

    const { photoKeys } = await deleteAccountData(user.id);
    // Not awaited: storage being slow or down mustn't hold up the answer.
    // deleteStoredPhoto never throws (and skips when storage isn't set up).
    void Promise.all(photoKeys.map((key) => deleteStoredPhoto(key)));

    try {
      await clerkClient.users.deleteUser(user.clerk_user_id);
    } catch (err) {
      if (!isClerkNotFound(err)) {
        console.error(`Couldn't delete Clerk user for user ${user.id}:`, err);
        res.status(502).json({
          error: "Couldn't finish deleting your account. Try again.",
        });
        return;
      }
    }

    await forgetClerkUser(user.id);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
}
