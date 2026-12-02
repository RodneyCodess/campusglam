import { z } from "zod";
import {
  hasAtLeastOneField,
  idParamSchema,
  optionalText,
  paginationFields,
} from "./common";
import { contactListSchema } from "./contact";
import { paymentMethodsSchema } from "./payment";
import { SERVICE_CATEGORIES } from "./services";

// The areas the app accepts. "both_campuses": the provider travels to
// North and South Campus (added by the
// add_client_contact_methods_and_both_campuses migration).
// provider_profiles_campus_area_check still also allows "downtown" and
// "off_campus"; the app no longer accepts those.
export const CAMPUS_AREAS = [
  "north_campus",
  "south_campus",
  "both_campuses",
] as const;

export type CampusArea = (typeof CAMPUS_AREAS)[number];

const campusArea = z.enum(CAMPUS_AREAS, {
  error: `Campus area must be one of: ${CAMPUS_AREAS.join(", ")}`,
});

// The only fields a provider can set. strictObject rejects anything else
// (id, user_id, verification_status, ...) with a 400. photo_url isn't here
// either: it only changes through the /api/providers/me/photo endpoints.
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
  is_accepting_bookings: z
    .boolean("is_accepting_bookings must be true or false")
    .optional(),
  // null clears it.
  campus_area: campusArea.nullable().optional(),
  // How students pay them (checkboxes; the old free-text payment_info is
  // no longer accepted). Types are public, handles private.
  payment_methods: paymentMethodsSchema.optional(),
  // How clients reach them after they accept (their UB email is added
  // automatically). Private: only on the client's confirmed bookings.
  contact_methods: contactListSchema.optional(),
  // Where they work. Shown on the profile only if is_address_public.
  work_address: optionalText(200, "Work address"),
  is_address_public: z
    .boolean("is_address_public must be true or false")
    .optional(),
};

// POST /api/providers: bio required, everything else optional.
export const createProviderSchema = z.strictObject(editableFields);

// PATCH /api/providers/me: every field optional, but send at least one.
// is_paused can only be changed here, not set when creating.
export const updateProviderSchema = z
  .strictObject({
    ...editableFields,
    is_paused: z.boolean("is_paused must be true or false"),
  })
  .partial()
  .refine(hasAtLeastOneField, "Send at least one field");

// POST /api/providers/me/close: the person typed SHUT DOWN in the dialog.
export const closeBusinessSchema = z.strictObject({
  confirm: z.literal("SHUT DOWN", { error: "Type SHUT DOWN to confirm" }),
});

// :id in /api/providers/:id
export const providerIdSchema = idParamSchema("Provider");

// A list query parameter: ?name=a,b or ?name=a&name=b (or both). Split on
// commas, trim, and drop duplicates; every value must be in `values`, so
// "name=" (empty) is a 400.
function queryList<const T extends readonly [string, ...string[]]>(
  name: string,
  values: T,
) {
  return z.preprocess(
    (value) => {
      const parts = Array.isArray(value) ? value : [value];
      if (!parts.every((part) => typeof part === "string")) {
        return value; // let z.array report "must be text"
      }
      return parts
        .flatMap((part) => part.split(","))
        .map((part) => part.trim());
    },
    z
      .array(
        z.enum(values, {
          error: `${name} must be one of: ${values.join(", ")}`,
        }),
        `${name} must be text`,
      )
      .transform((list) => [...new Set(list)]),
  );
}

// Haircut audiences a browse filter can ask for. "all" isn't one: services
// marked "all" match both.
export const HAIRCUT_FILTERS = ["mens", "womens"] as const;

// GET /api/providers?q=&category=&haircut=&min_price=&max_price=&area=
//   &min_rating=&new_only=&limit=&offset=
export const listProvidersQuerySchema = z
  .object({
    q: z
      .string("q must be text")
      .trim()
      .min(2, "q must be at least 2 characters")
      .max(50, "q must be 50 characters or fewer")
      .optional(),
    category: queryList("category", SERVICE_CATEGORIES).optional(),
    haircut: queryList("haircut", HAIRCUT_FILTERS).optional(),
    min_price: z.coerce
      .number("min_price must be a number")
      .min(0, "min_price can't be negative")
      .optional(),
    max_price: z.coerce
      .number("max_price must be a number")
      .positive("max_price must be more than 0")
      .optional(),
    area: campusArea.optional(),
    min_rating: z.coerce
      .number("min_rating must be a number")
      .min(1, "min_rating must be from 1 to 5")
      .max(5, "min_rating must be from 1 to 5")
      .optional(),
    new_only: z
      .enum(["true", "false"], { error: "new_only must be true or false" })
      .transform((value) => value === "true")
      .optional(),
    ...paginationFields,
  })
  .refine(
    ({ min_price, max_price }) =>
      min_price === undefined ||
      max_price === undefined ||
      min_price <= max_price,
    {
      message: "min_price can't be more than max_price",
      path: ["min_price"],
    },
  );

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type ListProvidersQuery = z.infer<typeof listProvidersQuerySchema>;
