// Payment method rules the API enforces. The client has a COPY in
// client/src/lib/paymentRules.ts (the client never imports from server/);
// keep the two identical below the header. Plain TypeScript with no
// imports: no zod, no Node or browser APIs.

export const PAYMENT_TYPES = [
  "cash",
  "card",
  "cash_app",
  "venmo",
  "paypal",
  "zelle",
] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export interface PaymentMethod {
  type: PaymentType;
  // Cash App "$name", Venmo "@name", PayPal/Zelle an email or phone (PayPal
  // also a username). null for cash and card.
  handle: string | null;
}

export interface PaymentDraft {
  type: string;
  handle?: string | null;
}

export const PAYMENT_TYPE_NAMES: Record<PaymentType, string> = {
  cash: "Cash",
  card: "Card",
  cash_app: "Cash App",
  venmo: "Venmo",
  paypal: "PayPal",
  zelle: "Zelle",
};

// Hint inside the handle box; null means the type has no box.
export const PAYMENT_PLACEHOLDERS: Record<PaymentType, string | null> = {
  cash: null,
  card: null,
  cash_app: "$yourname",
  venmo: "@yourname",
  paypal: "Username or email",
  zelle: "Phone or email for Zelle",
};

export const MAX_PAYMENT_HANDLE = 100;

const CASH_APP = /^\$?([A-Za-z0-9_]{1,20})$/;
const VENMO = /^@?([A-Za-z0-9_-]{1,30})$/;
const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PAYPAL_USERNAME = /^[A-Za-z0-9_.-]{1,50}$/;
const PHONE_CHARS = /^\+?[\d\s().-]+$/;

export function isPaymentType(value: unknown): value is PaymentType {
  return (
    typeof value === "string" &&
    (PAYMENT_TYPES as readonly string[]).includes(value)
  );
}

export function needsHandle(type: PaymentType): boolean {
  return PAYMENT_PLACEHOLDERS[type] !== null;
}

// A phone number: 7 to 15 digits with the usual punctuation. Stored as
// typed (trimmed), since it's only shown, never dialled.
function isPhone(text: string): boolean {
  if (!PHONE_CHARS.test(text)) return false;
  const digits = text.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}

// Cleans up one method. Returns the stored form or a message for the field.
export function parsePaymentMethod(
  draft: PaymentDraft,
):
  | { method: PaymentMethod; error?: undefined }
  | { method?: undefined; error: string } {
  if (!isPaymentType(draft.type)) {
    return { error: "Pick a payment method from the list." };
  }
  const type = draft.type;
  const handle = typeof draft.handle === "string" ? draft.handle.trim() : "";
  if (!needsHandle(type)) {
    return { method: { type, handle: null } };
  }
  if (handle === "") {
    return {
      error:
        type === "zelle"
          ? "Enter your Zelle phone or email."
          : `Enter your ${PAYMENT_TYPE_NAMES[type]} name.`,
    };
  }
  if (handle.length > MAX_PAYMENT_HANDLE) {
    return { error: `Use ${MAX_PAYMENT_HANDLE} characters or fewer.` };
  }
  if (type === "cash_app") {
    const match = CASH_APP.exec(handle);
    if (!match) {
      return { error: "Use letters, numbers and _ (max 20), like $yourname." };
    }
    return { method: { type, handle: `$${match[1]}` } };
  }
  if (type === "venmo") {
    const match = VENMO.exec(handle);
    if (!match) {
      return {
        error: "Use letters, numbers, - and _ (max 30), like @yourname.",
      };
    }
    return { method: { type, handle: `@${match[1]}` } };
  }
  if (EMAIL.test(handle) || isPhone(handle)) {
    return { method: { type, handle } };
  }
  if (type === "paypal" && PAYPAL_USERNAME.test(handle)) {
    return { method: { type, handle } };
  }
  return {
    error:
      type === "paypal"
        ? "Enter a PayPal username, email or phone."
        : "Enter a phone number or email.",
  };
}

// Puts methods in PAYMENT_TYPES order, so every screen lists them the same.
export function sortPaymentMethods<T extends { type: PaymentType }>(
  methods: T[],
): T[] {
  return [...methods].sort(
    (a, b) => PAYMENT_TYPES.indexOf(a.type) - PAYMENT_TYPES.indexOf(b.type),
  );
}

// A provider's list: each valid, no type twice. Returns the cleaned list
// or the first problem.
export function parsePaymentMethods(
  drafts: PaymentDraft[],
):
  | { methods: PaymentMethod[]; error?: undefined }
  | { methods?: undefined; error: string } {
  const seen = new Set<string>();
  const methods: PaymentMethod[] = [];
  for (const draft of drafts) {
    if (seen.has(draft.type)) {
      return { error: "Each payment method can only be listed once." };
    }
    seen.add(draft.type);
    const result = parsePaymentMethod(draft);
    if (result.error !== undefined) return { error: result.error };
    methods.push(result.method);
  }
  return { methods: sortPaymentMethods(methods) };
}

// Keeps only well-formed methods from stored JSON, so a bad row can't
// break a page.
export function storedPaymentMethods(raw: unknown): PaymentMethod[] {
  if (!Array.isArray(raw)) return [];
  return sortPaymentMethods(
    raw.flatMap((item): PaymentMethod[] => {
      if (!item || typeof item !== "object") return [];
      const { type, handle } = item as Record<string, unknown>;
      if (!isPaymentType(type)) return [];
      if (!needsHandle(type)) return [{ type, handle: null }];
      return typeof handle === "string" && handle.trim() !== ""
        ? [{ type, handle }]
        : [];
    }),
  );
}

// "Cash, Card and Venmo". "" for none.
export function describePaymentTypes(types: readonly PaymentType[]): string {
  const names = sortPaymentMethods(
    [...new Set(types)].map((type) => ({ type })),
  ).map(({ type }) => PAYMENT_TYPE_NAMES[type]);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
