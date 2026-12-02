import type { Knex } from "knex";
import { cancelOpenAppointments } from "./appointments";

// Removes a provider's business data inside the caller's transaction. Used
// when an account is deleted (db/users.ts) and when a shut-down business
// passes its reopen window (db/purge.ts). The caller must already hold
// FOR UPDATE locks on the users row and then the provider_profiles row
// (always in that order, so the callers can't deadlock).
//
// - Cancels every booking that can still happen, with `reason`.
// - Deletes availability and service photos; returns the storage keys of
//   the service photos and the profile photo so the caller can delete the
//   files after the commit.
// - Services and the profile are deleted when no appointment points at
//   them. Otherwise appointments.service_id / provider_id still need them,
//   so they're emptied and hidden instead (profileKept: true).
//
// Past appointments and reviews stay.
export async function removeProviderData(
  trx: Knex.Transaction,
  providerId: number,
  reason: string,
): Promise<{ photoKeys: string[]; profileKept: boolean }> {
  const photoKeys: string[] = [];
  await cancelOpenAppointments(trx, { providerId }, reason);

  const profile = await trx("provider_profiles")
    .where({ id: providerId })
    .first("photo_url");
  const serviceIds = trx("services")
    .select("id")
    .where({ provider_id: providerId });
  const images: { image_url: string }[] = await trx("service_images")
    .whereIn("service_id", serviceIds)
    .select("image_url");
  photoKeys.push(...images.map((image) => image.image_url));
  if (profile?.photo_url) photoKeys.push(profile.photo_url);

  await trx("service_images").whereIn("service_id", serviceIds).delete();
  await trx("availability").where({ provider_id: providerId }).delete();

  const bookedServiceIds = trx("appointments")
    .distinct("service_id")
    .where({ provider_id: providerId });
  await trx("services")
    .where({ provider_id: providerId })
    .whereNotIn("id", bookedServiceIds)
    .delete();
  // Still booked in the past: keep the title (it's on the client's
  // booking history), drop the rest.
  await trx("services")
    .where({ provider_id: providerId })
    .update({ is_active: false, description: null });

  const hasAppointments = await trx("appointments")
    .where({ provider_id: providerId })
    .first("id");
  if (!hasAppointments) {
    // No appointments means no services are left either.
    await trx("provider_profiles").where({ id: providerId }).delete();
    return { photoKeys, profileKept: false };
  }

  await trx("provider_profiles")
    .where({ id: providerId })
    .update({
      business_name: null,
      bio: null,
      photo_url: null,
      instagram_handle: null,
      payment_info: null,
      payment_methods: JSON.stringify([]),
      contact_methods: JSON.stringify([]),
      work_address: null,
      is_address_public: false,
      campus_area: null,
      is_accepting_bookings: false,
      is_paused: true,
      closed_at: trx.raw("COALESCE(closed_at, now())"),
    });
  return { photoKeys, profileKept: true };
}
