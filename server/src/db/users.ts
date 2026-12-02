import { expiredClosedSql, reopenDeadline } from "../lib/retention";
import { photoUrl } from "../lib/storage";
import { type Contact, storedContacts } from "../shared/contact";
import { CANCEL_REASONS, cancelOpenAppointments } from "./appointments";
import { removeProviderData } from "./providerRemoval";
import { db } from "./knex";

export interface User {
  id: number;
  clerk_user_id: string;
  full_name: string;
  email: string;
  campus: string;
  is_provider: boolean;
  // Set when the account was deleted. The row stays (past appointments and
  // reviews point at it) without personal data.
  deleted_at: Date | null;
  // Old single contact: kept in the table, no longer read or written.
  contact_type: string | null;
  contact_value: string | null;
  contact_label: string | null;
  // "How providers reach you": a list, [] when not set.
  contact_methods: unknown;
  // Storage key of the account photo, or null.
  photo_url: string | null;
  created_at: Date;
}

// What GET /api/users/me (and sync) send: photo_url as a full address and
// the contact as one object.
export type UserResponse = Omit<
  User,
  "contact_type" | "contact_value" | "contact_label" | "contact_methods"
> & {
  contact_methods: Contact[];
  // Set while the user's business is shut down but can still be reopened.
  // (A business past its reopen window counts as gone: is_provider is
  // false and this is null.)
  business_closed: { closed_at: Date; reopen_by: Date } | null;
};

// What the API sends for a users row. Looks up the provider profile, so
// is_provider and business_closed reflect a closed or expired business
// right away (the Dashboard link depends on them).
export async function toUserResponse(user: User): Promise<UserResponse> {
  // The old single-contact columns are never sent.
  const rest: Partial<User> = { ...user };
  delete rest.contact_type;
  delete rest.contact_value;
  delete rest.contact_label;
  delete rest.contact_methods;
  const profile: { closed_at: Date | null } | undefined = await db(
    "provider_profiles",
  )
    .where({ user_id: user.id })
    .whereRaw(`NOT ${expiredClosedSql("provider_profiles")}`)
    .first("closed_at");
  return {
    ...(rest as Omit<
      User,
      "contact_type" | "contact_value" | "contact_label" | "contact_methods"
    >),
    is_provider: Boolean(profile),
    photo_url: photoUrl(user.photo_url),
    contact_methods: storedContacts(user.contact_methods),
    business_closed: profile?.closed_at
      ? {
          closed_at: profile.closed_at,
          reopen_by: reopenDeadline(profile.closed_at),
        }
      : null,
  };
}

// Sets the account's contacts ([] clears them).
export async function updateUserContacts(
  userId: number,
  contacts: Contact[],
): Promise<User> {
  const [user] = await db<User>("users")
    .where({ id: userId })
    .update({ contact_methods: JSON.stringify(contacts) })
    .returning("*");
  return user;
}

// Sets (or, with null, clears) the account photo. Returns the updated user
// and the previous key, so the caller can delete the old file after the
// commit. FOR UPDATE makes two photo changes at once take turns.
export function replaceUserPhoto(
  userId: number,
  key: string | null,
): Promise<{ user: User; previous: string | null }> {
  return db.transaction(async (trx) => {
    const current = await trx<User>("users")
      .where({ id: userId })
      .forUpdate()
      .first("photo_url");
    const [user] = await trx<User>("users")
      .where({ id: userId })
      .update({ photo_url: key })
      .returning("*");
    return { user, previous: current?.photo_url ?? null };
  });
}

export interface NewUser {
  clerk_user_id: string;
  full_name: string;
  email: string;
}

export function findUserByClerkId(clerkUserId: string) {
  return db<User>("users").where({ clerk_user_id: clerkUserId }).first();
}

// Two sync requests can arrive at once (React StrictMode runs effects twice
// in dev). ON CONFLICT DO NOTHING lets the second insert quietly skip, and
// both requests then read back the same row.
export async function insertUserIfMissing(user: NewUser): Promise<User> {
  await db<User>("users").insert(user).onConflict("clerk_user_id").ignore();

  const saved = await findUserByClerkId(user.clerk_user_id);
  if (!saved) {
    throw new Error(`User ${user.clerk_user_id} missing right after insert`);
  }
  return saved;
}

// Postgres error code 23505 means a unique constraint was violated.
export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "23505"
  );
}

// Removes a user's data in ONE transaction (DELETE /api/users/me). Safe to
// run again: a retry after a failed Clerk deletion finds nothing new to
// cancel or remove and keeps the first deleted_at.
//
// - Cancels every booking that can still happen, as client and as provider.
// - On the user's past bookings as a client, clears what they typed
//   (location details, notes).
// - Removes the account photo (its key is returned too) and contact, and
//   the contact copies on their bookings.
// - Provider: removes availability, service photos and the profile photo
//   (their storage keys are returned so the caller can delete the files
//   after the commit). Services and the profile are deleted when no
//   appointment points at them; otherwise appointments.service_id and
//   provider_id still need them, so they're emptied and hidden instead.
// - The users row is kept but emptied, and its email is replaced so the
//   address is free to sign up again. clerk_user_id stays until the Clerk
//   user is deleted, so a failed Clerk call can be retried.
//
// Past appointments and reviews stay, so the other person keeps their
// history and the provider keeps their rating. Names show as "Deleted user"
// (see DELETED_USER_NAME).
export function deleteAccountData(
  userId: number,
): Promise<{ photoKeys: string[] }> {
  return db.transaction(async (trx) => {
    // Locks the row, so two delete requests at once take turns.
    const user = await trx<User>("users")
      .where({ id: userId })
      .forUpdate()
      .first();
    if (!user) {
      return { photoKeys: [] };
    }

    const reason = CANCEL_REASONS.accountDeleted;
    await cancelOpenAppointments(trx, { clientId: userId }, reason);
    await trx("appointments")
      .where({ client_id: userId })
      .update({
        location_details: null,
        client_notes: null,
        client_contact_type: null,
        client_contact_value: null,
        client_contact_label: null,
        client_contact_methods: JSON.stringify([]),
      });

    const photoKeys: string[] = [];
    if (user.photo_url) photoKeys.push(user.photo_url);
    const profile = await trx("provider_profiles")
      .where({ user_id: userId })
      .forUpdate()
      .first("id");

    if (profile) {
      const removed = await removeProviderData(trx, profile.id, reason);
      photoKeys.push(...removed.photoKeys);
    }

    await trx("users")
      .where({ id: userId })
      .update({
        full_name: "",
        email: `deleted-user-${userId}@deleted.invalid`,
        is_provider: false,
        contact_type: null,
        contact_value: null,
        contact_label: null,
        contact_methods: JSON.stringify([]),
        photo_url: null,
        deleted_at: trx.raw("COALESCE(deleted_at, now())"),
      });

    return { photoKeys };
  });
}

// After the Clerk user is gone: drop the last link to it. The new value is
// unique (clerk_user_id is UNIQUE) and can never match a real Clerk id.
export async function forgetClerkUser(userId: number): Promise<void> {
  await db("users")
    .where({ id: userId })
    .update({ clerk_user_id: `deleted_${userId}` });
}
