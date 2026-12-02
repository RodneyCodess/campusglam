import { Router } from "express";
import {
  confirmUserPhoto,
  createUserPhotoUpload,
  deleteMe,
  getMe,
  removeUserPhoto,
  syncUser,
  updateMe,
} from "../controllers/users";
import { requireStorage } from "../lib/storage";
import { requireSignedIn } from "../middleware/requireSignedIn";
import {
  requireUser,
  requireUserEvenIfDeleted,
} from "../middleware/requireUser";

export const usersRouter = Router();

usersRouter.post("/api/users/sync", requireSignedIn, syncUser);
usersRouter.get("/api/users/me", requireUser, getMe);
usersRouter.patch("/api/users/me", requireUser, updateMe);
// Account photo. requireStorage answers 503 if photo storage isn't
// configured (dev only).
usersRouter.post(
  "/api/users/me/photo/upload",
  requireUser,
  requireStorage,
  createUserPhotoUpload,
);
usersRouter.post(
  "/api/users/me/photo",
  requireUser,
  requireStorage,
  confirmUserPhoto,
);
usersRouter.delete(
  "/api/users/me/photo",
  requireUser,
  requireStorage,
  removeUserPhoto,
);
// Also works for an account already marked deleted, so a failed Clerk step
// can be retried.
usersRouter.delete("/api/users/me", requireUserEvenIfDeleted, deleteMe);
