import { getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";
import { findUserByClerkId } from "../db/users";

export const ACCOUNT_DELETED = "This account was deleted.";

function loadUser({ allowDeleted }: { allowDeleted: boolean }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isAuthenticated, userId } = getAuth(req);
      if (!isAuthenticated || !userId) {
        res.status(401).json({ error: "You must be signed in." });
        return;
      }

      // Signed in with Clerk but POST /api/users/sync never created a row.
      const user = await findUserByClerkId(userId);
      if (!user) {
        res.status(403).json({
          error:
            "Your CampusGlam account isn't set up yet. Sign out and sign in again to finish setup.",
        });
        return;
      }

      // The data is gone but the Clerk login is still there (the Clerk
      // call failed). Only DELETE /api/users/me may run, to finish the job.
      if (user.deleted_at && !allowDeleted) {
        res.status(410).json({ error: ACCOUNT_DELETED });
        return;
      }

      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// Use on any route that needs the logged-in user's users row.
// After it runs, the row is available as req.user.
export const requireUser = loadUser({ allowDeleted: false });

// Only for DELETE /api/users/me, so a deletion whose Clerk step failed can
// be retried.
export const requireUserEvenIfDeleted = loadUser({ allowDeleted: true });
