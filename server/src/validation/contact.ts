import { z } from "zod";
import {
  type Contact,
  CONTACT_TYPES,
  MAX_PROVIDER_CONTACTS,
  parseContact,
  parseContactList,
} from "../shared/contact";

// Zod wrappers around the shared rules in shared/contact.ts, so the server
// and the client accept exactly the same contacts.

const contactDraft = z.strictObject({
  type: z.enum(CONTACT_TYPES, {
    error: `type must be one of: ${CONTACT_TYPES.join(", ")}`,
  }),
  value: z.string("value must be text"),
  label: z.string("label must be text").nullable().optional(),
});

// One contact: {type, value, label?}. Cleaned up (handle without "@",
// phone as digits) or a 400 with the shared message.
export const contactSchema = contactDraft.transform((draft, ctx): Contact => {
  const result = parseContact(draft);
  if (result.error !== undefined) {
    ctx.addIssue({ code: "custom", message: result.error });
    return z.NEVER;
  }
  return result.contact;
});

// A list of contacts (providers and clients): up to MAX_PROVIDER_CONTACTS,
// one Instagram, one phone, no exact repeats.
export const contactListSchema = z
  .array(contactDraft, "contact_methods must be a list")
  .max(MAX_PROVIDER_CONTACTS, `Add up to ${MAX_PROVIDER_CONTACTS} contacts.`)
  .transform((drafts, ctx): Contact[] => {
    const result = parseContactList(drafts);
    if (result.error !== undefined) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.contacts;
  });
