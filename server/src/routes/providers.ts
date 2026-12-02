import { Router } from "express";
import {
  closeMyBusiness,
  createProvider,
  getMyProvider,
  getProvider,
  listProviders,
  reopenMyBusiness,
  updateMyProvider,
} from "../controllers/providers";
import {
  confirmProviderPhoto,
  createProviderPhotoUpload,
  removeProviderPhoto,
} from "../controllers/providerPhoto";
import { requireStorage } from "../lib/storage";
import { requireProvider } from "../middleware/requireProvider";
import { requireUser } from "../middleware/requireUser";

export const providersRouter = Router();

providersRouter.get("/api/providers", requireUser, listProviders);
providersRouter.post("/api/providers", requireUser, createProvider);
// /me must come before /:id, or Express would treat "me" as an id.
providersRouter.get("/api/providers/me", requireUser, getMyProvider);
providersRouter.patch("/api/providers/me", requireUser, updateMyProvider);
providersRouter.post(
  "/api/providers/me/close",
  requireUser,
  requireProvider,
  closeMyBusiness,
);
// No requireProvider: the handler answers 410 when the reopen window has
// passed (requireProvider would hide that business and answer 403).
providersRouter.post("/api/providers/me/reopen", requireUser, reopenMyBusiness);
// Profile photo. requireProvider answers 403 without a profile;
// requireStorage answers 503 if photo storage isn't configured (dev only).
providersRouter.post(
  "/api/providers/me/photo/upload",
  requireUser,
  requireProvider,
  requireStorage,
  createProviderPhotoUpload,
);
providersRouter.post(
  "/api/providers/me/photo",
  requireUser,
  requireProvider,
  requireStorage,
  confirmProviderPhoto,
);
providersRouter.delete(
  "/api/providers/me/photo",
  requireUser,
  requireProvider,
  requireStorage,
  removeProviderPhoto,
);
providersRouter.get("/api/providers/:id", requireUser, getProvider);
