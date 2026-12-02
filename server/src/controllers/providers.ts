import type { NextFunction, Request, Response } from "express";
import {
  closeProviderBusiness,
  createProviderProfile,
  findActiveServicesByProviderId,
  findOwnProviderWithRatings,
  findProviderByUserId,
  findProviderByUserIdIncludingExpired,
  findPublicProviderById,
  listPublicProviders,
  reopenProviderBusiness,
  updateProviderByUserId,
} from "../db/providers";
import { purgeProvider } from "../db/purge";
import { isUniqueViolation } from "../db/users";
import { CLOSED_RETENTION_DAYS } from "../lib/retention";
import { deleteStoredPhoto } from "../lib/storage";
import {
  closeBusinessSchema,
  createProviderSchema,
  listProvidersQuerySchema,
  providerIdSchema,
  updateProviderSchema,
} from "../validation/providers";
import { sendValidationError } from "../validation/respond";

const ALREADY_PROVIDER = "You already have a provider profile.";
const NO_PROFILE = "You don't have a provider profile yet.";
const PROVIDER_NOT_FOUND = "Provider not found.";

// POST /api/providers
// Creates the signed-in user's provider profile.
export async function createProvider(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = createProviderSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    // The owner always comes from the login, never from the request body.
    const userId = req.user!.id;

    // A closed business that can still be reopened counts as a profile
    // (409; the client sends them to Account to reopen it). One past its
    // reopen window is gone: purge it now instead of waiting for the job,
    // so the new profile doesn't collide with it.
    const existing = await findProviderByUserIdIncludingExpired(userId);
    if (existing?.is_expired) {
      const purged = await purgeProvider(existing.id);
      void Promise.all(
        (purged?.photoKeys ?? []).map((key) => deleteStoredPhoto(key)),
      );
    } else if (existing) {
      res.status(409).json({ error: ALREADY_PROVIDER });
      return;
    }

    try {
      const profile = await createProviderProfile(userId, parsed.data);
      res.status(201).json(profile);
    } catch (err) {
      // Two requests at once: provider_profiles.user_id is unique, so the
      // second insert fails and its transaction rolls back.
      if (isUniqueViolation(err)) {
        res.status(409).json({ error: ALREADY_PROVIDER });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// GET /api/providers/me
export async function getMyProvider(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const profile = await findOwnProviderWithRatings(req.user!.id);
    if (!profile) {
      res.status(404).json({ error: NO_PROFILE });
      return;
    }
    res.json(profile);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/providers/me
export async function updateMyProvider(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = updateProviderSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    // A closed business stays paused until it's reopened (POST
    // /api/providers/me/reopen), so pausing can't be switched here.
    if (parsed.data.is_paused !== undefined) {
      const current = await findProviderByUserId(req.user!.id);
      if (current?.closed_at) {
        res
          .status(409)
          .json({ error: "Your business is closed. Reopen it first." });
        return;
      }
    }

    const profile = await updateProviderByUserId(req.user!.id, parsed.data);
    if (!profile) {
      res.status(404).json({ error: NO_PROFILE });
      return;
    }
    res.json(profile);
  } catch (err) {
    next(err);
  }
}

// GET /api/providers/:id
// One provider's public profile plus their active services.
export async function getProvider(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsedId = providerIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      sendValidationError(res, parsedId.error);
      return;
    }

    const provider = await findPublicProviderById(parsedId.data);
    if (!provider) {
      res.status(404).json({ error: PROVIDER_NOT_FOUND });
      return;
    }

    const services = await findActiveServicesByProviderId(provider.id);
    res.json({ ...provider, services });
  } catch (err) {
    next(err);
  }
}

// GET /api/providers?q=&category=&haircut=&min_price=&max_price=&area=&min_rating=
//   &new_only=&limit=20&offset=0
// The browse feed, in a daily rotating order (see listPublicProviders).
export async function listProviders(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = listProvidersQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { limit, offset } = parsed.data;
    const providers = await listPublicProviders(parsed.data);
    res.json({ providers, limit, offset });
  } catch (err) {
    next(err);
  }
}

// POST /api/providers/me/close (provider only)
// Shuts the business down: hidden, no new bookings, and every booking that
// can still happen is cancelled. Body: { "confirm": "SHUT DOWN" }.
export async function closeMyBusiness(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = closeBusinessSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    res.json(await closeProviderBusiness(req.provider!.id));
  } catch (err) {
    next(err);
  }
}

// POST /api/providers/me/reopen
// Clears closed_at and is_paused, but only within CLOSED_RETENTION_DAYS of
// the shutdown (410 after that). Fine to call on an open business. No
// requireProvider: it hides expired businesses, and this needs to tell
// "too late" apart from "no profile".
export async function reopenMyBusiness(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const profile = await findProviderByUserIdIncludingExpired(req.user!.id);
    if (!profile) {
      res.status(404).json({ error: NO_PROFILE });
      return;
    }
    const reopened = profile.is_expired
      ? undefined
      : await reopenProviderBusiness(profile.id);
    if (!reopened) {
      res.status(410).json({
        error: `It's been more than ${CLOSED_RETENTION_DAYS} days since you closed your business, so it was deleted. You can become a provider again.`,
      });
      return;
    }
    res.json(reopened);
  } catch (err) {
    next(err);
  }
}
