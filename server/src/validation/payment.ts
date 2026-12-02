import { z } from "zod";
import {
  type PaymentMethod,
  PAYMENT_TYPES,
  parsePaymentMethods,
} from "../shared/payment";

// Zod wrapper around the shared rules in shared/payment.ts, so the server
// and the client accept exactly the same payment methods.
const paymentDraft = z.strictObject({
  type: z.enum(PAYMENT_TYPES, {
    error: `type must be one of: ${PAYMENT_TYPES.join(", ")}`,
  }),
  handle: z.string("handle must be text").nullable().optional(),
});

// A provider's payment methods: each type at most once; handles cleaned
// up ("$name", "@name") or a 400 with the shared message.
export const paymentMethodsSchema = z
  .array(paymentDraft, "payment_methods must be a list")
  .max(PAYMENT_TYPES.length, "Each payment method can only be listed once.")
  .transform((drafts, ctx): PaymentMethod[] => {
    const result = parsePaymentMethods(drafts);
    if (result.error !== undefined) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.methods;
  });
