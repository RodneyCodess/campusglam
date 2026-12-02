// Contact rules the API enforces. The client has a COPY in
// client/src/lib/contactRules.ts (the client never imports from server/);
// keep the two identical below the header. Plain TypeScript with no
// imports: no zod, no Node or browser APIs.
//
// The UB email isn't a contact type: it comes from the users row and is
// shown automatically.

export const CONTACT_TYPES = ["instagram", "phone", "other"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export interface Contact {
  type: ContactType;
  // instagram: the handle without "@". phone: digits, with a leading "+"
  // for non-US numbers. other: free text.
  value: string;
  // Only for "other", e.g. "Snapchat". null otherwise.
  label: string | null;
}

// What a form sends before it's cleaned up.
export interface ContactDraft {
  type: string;
  value: string;
  label?: string | null;
}

export const MAX_PROVIDER_CONTACTS = 3;
export const MAX_CONTACT_VALUE = 100;
export const MAX_CONTACT_LABEL = 30;

export const CONTACT_TYPE_NAMES: Record<ContactType, string> = {
  instagram: "Instagram",
  phone: "Phone",
  other: "Other",
};

// The hint inside the value box for each type.
export const CONTACT_PLACEHOLDERS: Record<ContactType, string> = {
  instagram: "@yourhandle",
  phone: "716 555 0123",
  other: "Username or link",
};

export const INSTAGRAM_HANDLE = /^[A-Za-z0-9._]{1,30}$/;
// Stored phone values: 10 US digits, or "+" and 8 to 15 digits.
const STORED_PHONE = /^(\d{10}|\+\d{8,15})$/;
// Control characters (tabs, new lines, ...) never belong in a contact.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function isContactType(value: unknown): value is ContactType {
  return (
    typeof value === "string" &&
    (CONTACT_TYPES as readonly string[]).includes(value)
  );
}

// "(716) 555-0123", "716.555.0123", "+1 716 555 0123" -> "7165550123".
// "+44 20 7946 0958" -> "+442079460958". null if it isn't a phone number.
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits.length === 10 ? digits : null;
}

// Cleans up a contact from a form. Returns the stored form, or an error
// message to show next to the field.
export function parseContact(
  draft: ContactDraft,
):
  | { contact: Contact; error?: undefined }
  | { contact?: undefined; error: string } {
  if (!isContactType(draft.type)) {
    return { error: "Pick Instagram, Phone or Other." };
  }
  if (typeof draft.value !== "string") {
    return { error: "Contact must be text." };
  }
  const value = draft.value.trim();
  if (value === "") {
    return { error: "Enter your contact." };
  }
  if (value.length > MAX_CONTACT_VALUE || CONTROL_CHARS.test(value)) {
    return { error: `Use ${MAX_CONTACT_VALUE} characters or fewer.` };
  }

  if (draft.type === "instagram") {
    const handle = value.replace(/^@/, "");
    if (!INSTAGRAM_HANDLE.test(handle)) {
      return { error: "Use letters, numbers, . and _ (max 30)." };
    }
    return { contact: { type: "instagram", value: handle, label: null } };
  }

  if (draft.type === "phone") {
    const phone = normalizePhone(value);
    if (!phone) {
      return { error: "Enter a phone number like 716 555 0123." };
    }
    return { contact: { type: "phone", value: phone, label: null } };
  }

  const label = typeof draft.label === "string" ? draft.label.trim() : "";
  if (label === "") {
    return { error: "Say what it is, e.g. Snapchat." };
  }
  if (label.length > MAX_CONTACT_LABEL || CONTROL_CHARS.test(label)) {
    return { error: `Keep the label to ${MAX_CONTACT_LABEL} characters.` };
  }
  return { contact: { type: "other", value, label } };
}

// A list of contacts (providers and clients): each one valid, at most
// MAX_PROVIDER_CONTACTS, one Instagram, one phone, no exact repeats. Returns the cleaned list or the first problem.
export function parseContactList(
  drafts: ContactDraft[],
):
  | { contacts: Contact[]; error?: undefined }
  | { contacts?: undefined; error: string } {
  if (drafts.length > MAX_PROVIDER_CONTACTS) {
    return { error: `Add up to ${MAX_PROVIDER_CONTACTS} contacts.` };
  }
  const contacts: Contact[] = [];
  const seen = new Set<string>();
  for (const draft of drafts) {
    const result = parseContact(draft);
    if (result.error !== undefined) return { error: result.error };
    const { type, value } = result.contact;
    // One Instagram and one phone; "other" may repeat (different apps).
    if (type !== "other" && contacts.some((c) => c.type === type)) {
      return { error: `Add one ${CONTACT_TYPE_NAMES[type]} contact.` };
    }
    const key = `${type}:${value.toLowerCase()}`;
    if (seen.has(key)) return { error: "That contact is listed twice." };
    seen.add(key);
    contacts.push(result.contact);
  }
  return { contacts };
}

// Shown to people: "716 555 0123", "+442079460958", "@handle", the text.
export function formatContactValue(contact: Contact): string {
  if (contact.type === "instagram") return `@${contact.value}`;
  if (contact.type === "phone" && /^\d{10}$/.test(contact.value)) {
    const v = contact.value;
    return `${v.slice(0, 3)} ${v.slice(3, 6)} ${v.slice(6)}`;
  }
  return contact.value;
}

// A link for a contact, or null when it should be plain text. Built only
// from values that pass the stored-format checks again, so a bad row can
// never become a javascript: or other unexpected link.
export function contactHref(contact: Contact): string | null {
  if (contact.type === "instagram" && INSTAGRAM_HANDLE.test(contact.value)) {
    return `https://instagram.com/${contact.value}`;
  }
  if (contact.type === "phone" && STORED_PHONE.test(contact.value)) {
    return contact.value.startsWith("+")
      ? `tel:${contact.value}`
      : `tel:+1${contact.value}`;
  }
  return null;
}

const SIMPLE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function emailHref(email: string): string | null {
  return SIMPLE_EMAIL.test(email) ? `mailto:${email}` : null;
}

// "Instagram and email", "Instagram, phone and email". Email is always
// last because everyone has it.
export function describeContactTypes(types: readonly ContactType[]): string {
  const inSentence: Record<ContactType, string> = {
    instagram: "Instagram",
    phone: "phone",
    other: "another app",
  };
  const names = [...new Set(types)].map((type) => inSentence[type]);
  names.push("email");
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// Three nullable columns -> one contact, or null if any part is missing.
export function contactFromColumns(
  type: string | null | undefined,
  value: string | null | undefined,
  label: string | null | undefined,
): Contact | null {
  if (!isContactType(type) || !value) return null;
  return { type, value, label: type === "other" ? (label ?? null) : null };
}

// Keeps only well-formed contacts from stored JSON (provider_profiles.
// contact_methods), so a bad row can't break a page.
export function storedContacts(raw: unknown): Contact[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { type, value, label } = item as Record<string, unknown>;
    const contact = contactFromColumns(
      typeof type === "string" ? type : null,
      typeof value === "string" ? value : null,
      typeof label === "string" ? label : null,
    );
    return contact ? [contact] : [];
  });
}
