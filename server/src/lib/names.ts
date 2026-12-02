// Shown instead of the name of anyone who deleted their account.
export const DELETED_USER_NAME = "Deleted user";

// How a reviewer is shown publicly: first name + last initial.
//   "Maya Johnson"      -> "Maya J."
//   "Maya Ann Johnson"  -> "Maya J."
//   "Maya"              -> "Maya"
//   ""                  -> "CampusGlam student"
export function reviewerDisplayName(fullName: string | null): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "CampusGlam student";
  }
  if (parts.length === 1) {
    return parts[0];
  }
  const lastInitial = parts[parts.length - 1][0].toUpperCase();
  return `${parts[0]} ${lastInitial}.`;
}

// A shut-down business whose reopen window passed (see db/purge.ts).
export const DELETED_PROVIDER_NAME = "Deleted provider";
