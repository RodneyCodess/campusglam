import { useId } from "react";
import {
  MAX_PAYMENT_HANDLE,
  PAYMENT_PLACEHOLDERS,
  PAYMENT_TYPE_NAMES,
  PAYMENT_TYPES,
  type PaymentType,
  needsHandle,
} from "../lib/paymentRules";
import "../styles/payment.css";

// What the editor holds: the ticked types, and what was typed for each.
// Handles typed for a type that's later unticked are kept, so ticking it
// again brings the text back. Check with checkPaymentDraft
// (lib/paymentForm.ts) before saving; the server runs the same rules.
export interface PaymentDraftState {
  checked: PaymentType[];
  handles: Partial<Record<PaymentType, string>>;
}

interface PaymentMethodsEditorProps {
  value: PaymentDraftState;
  onChange: (value: PaymentDraftState) => void;
  legend?: string;
  // Messages per type (an empty or invalid handle), shown under its box.
  errors?: Partial<Record<PaymentType, string>>;
  disabled?: boolean;
}

// The payment checkboxes: Cash, Card, Cash App, Venmo, PayPal, Zelle. The
// apps get a text box while ticked, with a hint for what to type.
export default function PaymentMethodsEditor({
  value,
  onChange,
  legend = "How clients can pay",
  errors = {},
  disabled = false,
}: PaymentMethodsEditorProps) {
  const id = useId();

  function toggle(type: PaymentType, on: boolean) {
    const checked = on
      ? PAYMENT_TYPES.filter((t) => t === type || value.checked.includes(t))
      : value.checked.filter((t) => t !== type);
    onChange({ ...value, checked });
  }

  return (
    <fieldset className="pay-editor" disabled={disabled}>
      <legend className="pay-legend">{legend}</legend>
      <ul className="pay-options">
        {PAYMENT_TYPES.map((type) => {
          const isChecked = value.checked.includes(type);
          const placeholder = PAYMENT_PLACEHOLDERS[type];
          const error = isChecked ? errors[type] : undefined;
          const inputId = `${id}-${type}`;
          const errorId = `${inputId}-error`;
          return (
            <li key={type} className="pay-option">
              <label className="pay-check">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(event) => toggle(type, event.target.checked)}
                />
                <span>{PAYMENT_TYPE_NAMES[type]}</span>
              </label>
              {isChecked && needsHandle(type) && placeholder && (
                <div className="pay-handle">
                  <label htmlFor={inputId} className="pay-visually-hidden">
                    {PAYMENT_TYPE_NAMES[type]} {placeholder}
                  </label>
                  <input
                    id={inputId}
                    className="pay-input"
                    type="text"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    placeholder={placeholder}
                    maxLength={MAX_PAYMENT_HANDLE}
                    required
                    value={value.handles[type] ?? ""}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    onChange={(event) =>
                      onChange({
                        ...value,
                        handles: {
                          ...value.handles,
                          [type]: event.target.value,
                        },
                      })
                    }
                  />
                  {error && (
                    <p id={errorId} className="pay-error" role="alert">
                      {error}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
