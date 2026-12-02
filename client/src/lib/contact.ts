import { type Contact, parseContact, parseContactList } from "./contactRules";

// The contact rules (contactRules.ts, a copy of the server's) plus the
// form helpers for the shared three-row editor (components/ContactRows).
export * from "./contactRules";

// What the three rows hold. Each row has its own text, so typing in one
// never shows up in another. An empty row means "not listed".
export interface ContactRowsValue {
  instagram: string;
  phone: string;
  otherLabel: string; // e.g. "Snapchat"
  otherValue: string; // e.g. "@yourname"
}

export type ContactRowKey = "instagram" | "phone" | "other";

// A message per row, plus `form` for the whole editor ("Add at least one").
export type ContactRowErrors = Partial<Record<ContactRowKey | "form", string>>;

export const EMPTY_CONTACT_ROWS: ContactRowsValue = {
  instagram: "",
  phone: "",
  otherLabel: "",
  otherValue: "",
};

// Saved contacts -> rows: each row from the first contact of its type
// (only one "other" fits; any more are kept out of the editor).
export function contactRowsFrom(
  contacts: Contact[] | null | undefined,
): ContactRowsValue {
  const list = contacts ?? [];
  const find = (type: Contact["type"]) =>
    list.find((contact) => contact.type === type);
  const instagram = find("instagram");
  const phone = find("phone");
  const other = find("other");
  return {
    instagram: instagram ? `@${instagram.value}` : "",
    phone: phone ? phone.value : "",
    otherLabel: other?.label ?? "",
    otherValue: other ? other.value : "",
  };
}

export function isBlankContactRows(rows: ContactRowsValue): boolean {
  return (
    rows.instagram.trim() === "" &&
    rows.phone.trim() === "" &&
    rows.otherLabel.trim() === "" &&
    rows.otherValue.trim() === ""
  );
}

// Rows -> the list to save, using the shared rules (the server checks the
// same). Empty rows are left out. `required`: at least one row filled
// (providers).
export function checkContactRows(
  rows: ContactRowsValue,
  { required = false }: { required?: boolean } = {},
):
  | { contacts: Contact[]; errors?: undefined }
  | { contacts?: undefined; errors: ContactRowErrors } {
  const errors: ContactRowErrors = {};
  const contacts: Contact[] = [];

  if (rows.instagram.trim() !== "") {
    const result = parseContact({ type: "instagram", value: rows.instagram });
    if (result.error !== undefined) errors.instagram = result.error;
    else contacts.push(result.contact);
  }
  if (rows.phone.trim() !== "") {
    const result = parseContact({ type: "phone", value: rows.phone });
    if (result.error !== undefined) errors.phone = result.error;
    else contacts.push(result.contact);
  }
  const otherLabel = rows.otherLabel.trim();
  const otherValue = rows.otherValue.trim();
  if (otherLabel !== "" || otherValue !== "") {
    if (otherValue === "") {
      errors.other = "Add your username or link.";
    } else {
      const result = parseContact({
        type: "other",
        value: otherValue,
        label: otherLabel,
      });
      if (result.error !== undefined) errors.other = result.error;
      else contacts.push(result.contact);
    }
  }

  if (Object.keys(errors).length > 0) return { errors };
  if (required && contacts.length === 0) {
    return { errors: { form: "Add at least one way to reach you." } };
  }
  const list = parseContactList(contacts);
  if (list.error !== undefined) return { errors: { form: list.error } };
  return { contacts: list.contacts };
}
