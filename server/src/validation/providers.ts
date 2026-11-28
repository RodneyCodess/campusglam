import { z } from "zod";
import {
  hasAtLeastOneField,
  idParamSchema,
  optionalText,
  paginationFields,
} from "./common";

// Must match provider_profiles_campus_area_check in the
// add_campus_area_to_provider_profiles migration.
export const CAMPUS_AREAS = [
  "north_campus",
  "south_campus",
  "downtown",
  "off_campus",
] as const;

export type CampusArea = (typeof CAMPUS_AREAS)[number];

const campusArea = z.enum(CAMPUS_AREAS, {
  error: `Campus area must be one of: ${CAMPUS_AREAS.join(", ")}`,
});

// The only fields a provider can set. strictObject rejects anything else
// (id, user_id, verification_status, ...) with a 400.
const editableFields = {
  bio: z
    .string({
      error: (issue) =>
        issue.input === undefined ? "Bio is required" : "Bio must be text",
    })
    .trim()
    .min(1, "Bio is required")
    .max(500, "Bio must be 500 characters or fewer"),
  business_name: optionalText(80, "Business name"),
  instagram_handle: z
    .string("Instagram handle must be text")
    .trim()
    .transform((value) => value.replace(/^@/, ""))
    .refine(
      (value) => value === "" || /^[A-Za-z0-9._]{1,30}$/.test(value),
      "Instagram handle can only use letters, numbers, . and _ (max 30)",
    )
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  photo_url: z
    .url({ protocol: /^https$/, error: "Photo URL must be an https:// link" })
    .max(2048, "Photo URL is too long")
    .nullable()
    .optional(),
  is_accepting_bookings: z
    .boolean("is_accepting_bookings must be true or false")
    .optional(),
  // null clears it.
  campus_area: campusArea.nullable().optional(),
};

// POST /api/providers: bio required, everything else optional.
export const createProviderSchema = z.strictObject(editableFields);

// PATCH /api/providers/me: every field optional, but send at least one.
export const updateProviderSchema = z
  .strictObject(editableFields)
  .partial()
  .refine(hasAtLeastOneField, "Send at least one field");

// :id in /api/providers/:id
export const providerIdSchema = idParamSchema("Provider");

// GET /api/providers?q=&max_price=&area=&limit=&offset=
export const listProvidersQuerySchema = z.object({
  q: z
    .string("q must be text")
    .trim()
    .min(2, "q must be at least 2 characters")
    .max(50, "q must be 50 characters or fewer")
    .optional(),
  max_price: z.coerce
    .number("max_price must be a number")
    .positive("max_price must be more than 0")
    .optional(),
  area: campusArea.optional(),
  ...paginationFields,
});

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type ListProvidersQuery = z.infer<typeof listProvidersQuerySchema>;
