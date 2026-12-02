// Form helpers for PaymentMethodsEditor (components/PaymentMethodsEditor).
import type { PaymentDraftState } from "../components/PaymentMethodsEditor";
import {
  type PaymentMethod,
  type PaymentType,
  PAYMENT_TYPE_NAMES,
  parsePaymentMethod,
  sortPaymentMethods,
} from "./paymentRules";

export function paymentDraftFrom(
  methods: PaymentMethod[] | null | undefined,
): PaymentDraftState {
  const list = methods ?? [];
  const handles: Partial<Record<PaymentType, string>> = {};
  for (const method of list) {
    if (method.handle) handles[method.type] = method.handle;
  }
  return { checked: list.map((method) => method.type), handles };
}

// Checks every ticked method. Returns the list to send, or a message per
// type to show under its box.
export function checkPaymentDraft(
  draft: PaymentDraftState,
):
  | { methods: PaymentMethod[]; errors?: undefined }
  | { methods?: undefined; errors: Partial<Record<PaymentType, string>> } {
  const methods: PaymentMethod[] = [];
  const errors: Partial<Record<PaymentType, string>> = {};
  for (const type of new Set(draft.checked)) {
    const result = parsePaymentMethod({ type, handle: draft.handles[type] });
    if (result.error !== undefined) errors[type] = result.error;
    else methods.push(result.method);
  }
  return Object.keys(errors).length > 0
    ? { errors }
    : { methods: sortPaymentMethods(methods) };
}

// "Venmo @name, Cash" for the "Pay your provider" line. Plain text only:
// handles are never turned into links.
export function formatPaymentMethods(methods: PaymentMethod[]): string {
  return sortPaymentMethods(methods)
    .map((method) =>
      method.handle
        ? `${PAYMENT_TYPE_NAMES[method.type]} ${method.handle}`
        : PAYMENT_TYPE_NAMES[method.type],
    )
    .join(", ");
}
