import type { Contact } from "../lib/contact";

export interface User {
  id: number;
  clerk_user_id: string;
  full_name: string;
  email: string;
  campus: string;
  is_provider: boolean;
  // Full address of the account photo, or null (show initials).
  photo_url: string | null;
  // "How providers reach you": up to 3 contacts, [] for none.
  contact_methods: Contact[];
  // Set while their business is shut down and can still be reopened
  // (until reopen_by). null otherwise. A business past that date counts as
  // deleted: is_provider is false then.
  business_closed: { closed_at: string; reopen_by: string } | null;
  created_at: string;
}
