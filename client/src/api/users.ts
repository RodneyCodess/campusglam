import type { Api } from "../hooks/useApi";
import type { Contact } from "../lib/contact";
import type { User } from "../types/user";
import { apiFetch } from "./client";

// Creates (or fetches) the users row for the signed-in Clerk user.
export function syncUser(token: string): Promise<User> {
  return apiFetch<User>("/api/users/sync", { method: "POST", token });
}

// Returns the signed-in user's row. Only works after syncUser has succeeded.
export function getMe(token: string): Promise<User> {
  return apiFetch<User>("/api/users/me", { token });
}

// Deletes the signed-in user's own account. Safe to retry if it fails.
export function deleteMyAccount(api: Api): Promise<{ deleted: true }> {
  return api<{ deleted: true }>("/api/users/me", {
    method: "DELETE",
    body: { confirm: "DELETE" },
  });
}

// Sets "How providers reach you" on the account. [] clears them.
export function updateMyContacts(
  api: Api,
  contactMethods: Contact[],
): Promise<User> {
  return api<User>("/api/users/me", {
    method: "PATCH",
    body: { contact_methods: contactMethods },
  });
}

// The account photo: steps 1 and 3 of the photo upload (lib/photos.ts).
export const ACCOUNT_PHOTO_PATHS = {
  uploadPath: "/api/users/me/photo/upload",
  confirmPath: "/api/users/me/photo",
};

export function removeMyPhoto(api: Api): Promise<User> {
  return api<User>("/api/users/me/photo", { method: "DELETE" });
}
