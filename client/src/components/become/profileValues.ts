import {
  checkContactRows,
  contactRowsFrom,
  type Contact,
  type ContactRowErrors,
  type ContactRowsValue,
} from "../../lib/contact";
import { checkPaymentDraft, paymentDraftFrom } from "../../lib/paymentForm";
import type { PaymentMethod, PaymentType } from "../../lib/paymentRules";
import type { CampusArea, ProviderInput } from "../../types/provider";
import type { PaymentDraftState } from "../PaymentMethodsEditor";

// The provider profile fields as the form holds them, plus the checks run
// before saving. Shared by ProviderProfileForm (dashboard) and the
// "Become a provider" steps, which hold these values in the page so Back
// never loses anything.

// Same limits as the server (docs/api.md, Provider profiles).
export const BUSINESS_NAME_MAX = 80;
export const BIO_MAX = 500;
export const WORK_ADDRESS_MAX = 200;
const INSTAGRAM_PATTERN = /^[A-Za-z0-9._]{1,30}$/;

export interface ProfileValues {
  business_name: string;
  bio: string;
  instagram_handle: string;
  campus_area: CampusArea | null;
  payment_methods: PaymentDraftState;
  contact_methods: ContactRowsValue;
  work_address: string;
  is_address_public: boolean;
}

// What a caller can start the form with: saved values, nulls allowed.
export interface ProfileInitial {
  business_name?: string | null;
  bio?: string | null;
  instagram_handle?: string | null;
  campus_area?: CampusArea | null;
  payment_methods?: PaymentMethod[] | null;
  contact_methods?: Contact[] | null;
  work_address?: string | null;
  is_address_public?: boolean | null;
}

export type ProfileField = keyof ProfileValues;
// Payment errors are per method (under each ticked box) and contact
// errors per row (plus one under the heading); the rest are one message
// per field.
export type PaymentErrors = Partial<Record<PaymentType, string>>;
export type TextField = Exclude<
  ProfileField,
  "payment_methods" | "contact_methods"
>;
export type FieldErrors = Partial<Record<TextField, string>> & {
  payment_methods?: PaymentErrors;
  contact_methods?: ContactRowErrors;
};
export type SetProfileField = <K extends ProfileField>(
  key: K,
  value: ProfileValues[K],
) => void;

// What the form hands to onSubmit: every profile field, cleaned.
export type ProfileSubmit = Required<
  Omit<ProviderInput, "is_accepting_bookings" | "is_paused">
>;

// Which step of "Become a provider" each field is on.
export const ABOUT_FIELDS: readonly ProfileField[] = ["business_name", "bio"];
// Fields inside the "More options" disclosure.
export const MORE_FIELDS: readonly ProfileField[] = [
  "instagram_handle",
  "payment_methods",
];

export function profileValues(initial: ProfileInitial = {}): ProfileValues {
  return {
    business_name: initial.business_name ?? "",
    bio: initial.bio ?? "",
    instagram_handle: initial.instagram_handle ?? "",
    campus_area: initial.campus_area ?? null,
    payment_methods: paymentDraftFrom(initial.payment_methods),
    contact_methods: contactRowsFrom(initial.contact_methods),
    work_address: initial.work_address ?? "",
    is_address_public: initial.is_address_public ?? false,
  };
}

// Checks every field. Returns the problems by field, and the cleaned input
// when there are none.
export function checkProfile(values: ProfileValues): {
  errors: FieldErrors;
  input: ProfileSubmit | null;
} {
  const businessName = values.business_name.trim();
  const bio = values.bio.trim();
  const handle = values.instagram_handle.trim().replace(/^@/, "");
  const workAddress = values.work_address.trim();
  const errors: FieldErrors = {};

  if (businessName === "") errors.business_name = "Add a business name.";
  if (bio === "") errors.bio = "Add a short bio.";
  if (handle !== "" && !INSTAGRAM_PATTERN.test(handle)) {
    errors.instagram_handle = "Use letters, numbers, . and _ (max 30).";
  }
  if (values.campus_area === null) {
    errors.campus_area = "Pick where you work.";
  }
  const payment = checkPaymentDraft(values.payment_methods);
  if (payment.errors !== undefined) {
    errors.payment_methods = payment.errors;
  }
  if (workAddress.length > WORK_ADDRESS_MAX) {
    errors.work_address = `${WORK_ADDRESS_MAX} characters max.`;
  }
  // Empty rows are left out; at least one row must be filled.
  const contacts = checkContactRows(values.contact_methods, {
    required: true,
  });
  if (contacts.errors !== undefined) {
    errors.contact_methods = contacts.errors;
  }

  if (
    Object.keys(errors).length > 0 ||
    contacts.errors !== undefined ||
    payment.errors !== undefined
  ) {
    return { errors, input: null };
  }
  return {
    errors,
    input: {
      business_name: businessName,
      bio,
      instagram_handle: handle || null,
      campus_area: values.campus_area,
      payment_methods: payment.methods,
      contact_methods: contacts.contacts,
      work_address: workAddress || null,
      is_address_public: values.is_address_public,
    },
  };
}

// Only the errors for some fields.
export function pickErrors(
  errors: FieldErrors,
  fields: readonly ProfileField[],
): FieldErrors {
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    if (errors[field]) picked[field] = errors[field];
  }
  return picked as FieldErrors;
}
