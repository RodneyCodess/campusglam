import { z } from "zod";
import { contactListSchema } from "./contact";

// PATCH /api/users/me: "How providers reach you", up to 3 contacts with
// the same rules as a provider's contact_methods. [] clears them.
export const updateMeSchema = z.strictObject({
  contact_methods: contactListSchema,
});

// DELETE /api/users/me: the person typed DELETE in the dialog.
export const deleteAccountSchema = z.strictObject({
  confirm: z.literal("DELETE", { error: "Type DELETE to confirm" }),
});
