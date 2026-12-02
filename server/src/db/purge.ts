import { DELETED_PROVIDER_NAME } from "../lib/names";
import { expiredClosedSql } from "../lib/retention";
import { deleteStoredPhoto } from "../lib/storage";
import { CANCEL_REASONS } from "./appointments";
import { db } from "./knex";
import { removeProviderData } from "./providerRemoval";

// Deletes shut-down businesses whose reopen window (CLOSED_RETENTION_DAYS)
// has passed. Run on server start, every 6 hours (src/index.ts), and by
// hand with `npm run purge:closed`.
//
// One transaction per provider. Each one locks the owner's users row and
// then the profile with FOR UPDATE SKIP LOCKED (the same order as account
// deletion and booking), so several server copies running at once never
// wait on or double-process the same provider: whoever gets the locks does
// it, the others skip it. Running it again is harmless: a purged provider
// no longer matches.
//
// The user's own account stays. Past appointments and reviews stay too;
// when appointments still point at the profile, removeProviderData keeps it
// as an empty, hidden row, and it's moved to a new placeholder user (a
// deleted account named "Deleted provider") so the real user is free to
// become a provider again.

// Expired, and not already purged (purged rows belong to a deleted
// placeholder user; deleted accounts were already cleaned up).
function expiredProfiles() {
  return db("provider_profiles")
    .join("users", "users.id", "provider_profiles.user_id")
    .whereRaw(expiredClosedSql("provider_profiles"))
    .whereNull("users.deleted_at");
}

// Purges one provider. Returns null if it was skipped (no longer expired,
// already purged, or another server copy holds it), or the storage keys of
// its photos.
export function purgeProvider(
  providerId: number,
): Promise<{ photoKeys: string[] } | null> {
  return db.transaction(async (trx) => {
    const owner = await trx("provider_profiles")
      .where({ id: providerId })
      .first("user_id");
    if (!owner) return null;

    // Lock order: users, then provider_profiles.
    const user = await trx("users")
      .where({ id: owner.user_id })
      .whereNull("deleted_at")
      .forUpdate()
      .skipLocked()
      .first("id");
    if (!user) return null;
    const profile = await trx("provider_profiles")
      .where({ id: providerId, user_id: owner.user_id })
      .whereRaw(expiredClosedSql("provider_profiles"))
      .forUpdate()
      .skipLocked()
      .first("id");
    if (!profile) return null;

    const { photoKeys, profileKept } = await removeProviderData(
      trx,
      providerId,
      CANCEL_REASONS.providerClosed,
    );

    if (profileKept) {
      const [placeholder] = await trx("users")
        .insert({
          clerk_user_id: `purged_provider_${providerId}`,
          full_name: DELETED_PROVIDER_NAME,
          email: `purged-provider-${providerId}@deleted.invalid`,
          is_provider: false,
          deleted_at: trx.fn.now(),
        })
        .returning("id");
      await trx("provider_profiles")
        .where({ id: providerId })
        .update({ user_id: placeholder.id });
    }
    await trx("users")
      .where({ id: owner.user_id })
      .update({ is_provider: false });

    return { photoKeys };
  });
}

// Purges every expired provider. Photo files are deleted after each
// commit, best effort (deleteStoredPhoto never throws and does nothing when
// storage isn't configured). Returns counts only.
export async function purgeClosedProviders(): Promise<{
  purged: number;
  skipped: number;
  failed: number;
}> {
  const rows: { id: number }[] = await expiredProfiles().select(
    "provider_profiles.id",
  );
  let purged = 0;
  let skipped = 0;
  let failed = 0;
  for (const { id } of rows) {
    try {
      const result = await purgeProvider(id);
      if (!result) {
        skipped += 1;
        continue;
      }
      purged += 1;
      await Promise.all(result.photoKeys.map((key) => deleteStoredPhoto(key)));
    } catch (err) {
      // One bad row mustn't stop the rest. Only the error's own message is
      // logged (see middleware/errorHandler.ts for why not the detail).
      failed += 1;
      console.error(
        `Purge of a closed provider failed: ${err instanceof Error ? err.message : "unknown error"}`,
      );
    }
  }
  return { purged, skipped, failed };
}
