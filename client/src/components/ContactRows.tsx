import { useId } from "react";
import {
  CONTACT_PLACEHOLDERS,
  type ContactRowErrors,
  type ContactRowsValue,
  MAX_CONTACT_LABEL,
  MAX_CONTACT_VALUE,
} from "../lib/contact";
import "../styles/contact.css";

interface ContactRowsProps {
  value: ContactRowsValue;
  onChange: (value: ContactRowsValue) => void;
  // The heading above the rows, e.g. "Contact".
  heading: string;
  // One short line right under the heading.
  help?: string;
  // From checkContactRows (lib/contact.ts): one per row, plus `form`
  // under the heading.
  errors?: ContactRowErrors;
  disabled?: boolean;
  // Extra class for the heading, so each form can match its own labels.
  headingClassName?: string;
}

// THE contact editor, used everywhere (Become a provider, Business >
// Profile, Account, booking dialog): three fixed rows, Instagram, Phone
// and Other (a name plus a value). An empty row isn't listed; any number
// of rows can be filled. Check with checkContactRows before saving.
export default function ContactRows({
  value,
  onChange,
  heading,
  help,
  errors = {},
  disabled = false,
  headingClassName,
}: ContactRowsProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const formErrorId = `${id}-error`;
  const rowError = (key: "instagram" | "phone" | "other") =>
    errors[key] ? `${id}-${key}-error` : undefined;

  function set(changes: Partial<ContactRowsValue>) {
    onChange({ ...value, ...changes });
  }

  return (
    <fieldset
      className="contact-rows"
      disabled={disabled}
      aria-describedby={
        [help ? helpId : "", errors.form ? formErrorId : ""]
          .filter(Boolean)
          .join(" ") || undefined
      }
    >
      <legend className={headingClassName ?? "contact-rows-heading"}>
        {heading}
      </legend>
      {errors.form && (
        <p id={formErrorId} className="contact-error" role="alert">
          {errors.form}
        </p>
      )}

      {help && (
        <p id={helpId} className="contact-rows-help">
          {help}
        </p>
      )}
      <div className="contact-row-edit">
        <label htmlFor={`${id}-instagram`} className="contact-row-label">
          Instagram
        </label>
        <div className="contact-row-fields">
          <input
            id={`${id}-instagram`}
            className="contact-input"
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={CONTACT_PLACEHOLDERS.instagram}
            maxLength={MAX_CONTACT_VALUE}
            value={value.instagram}
            aria-invalid={errors.instagram ? true : undefined}
            aria-describedby={rowError("instagram")}
            onChange={(event) => set({ instagram: event.target.value })}
          />
          {errors.instagram && (
            <p
              id={rowError("instagram")}
              className="contact-error"
              role="alert"
            >
              {errors.instagram}
            </p>
          )}
        </div>
      </div>

      <div className="contact-row-edit">
        <label htmlFor={`${id}-phone`} className="contact-row-label">
          Phone
        </label>
        <div className="contact-row-fields">
          <input
            id={`${id}-phone`}
            className="contact-input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder={CONTACT_PLACEHOLDERS.phone}
            maxLength={MAX_CONTACT_VALUE}
            value={value.phone}
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={rowError("phone")}
            onChange={(event) => set({ phone: event.target.value })}
          />
          {errors.phone && (
            <p id={rowError("phone")} className="contact-error" role="alert">
              {errors.phone}
            </p>
          )}
        </div>
      </div>

      <div className="contact-row-edit">
        <span id={`${id}-other`} className="contact-row-label">
          Other
        </span>
        <div className="contact-row-fields">
          <div className="contact-other-pair">
            <input
              className="contact-input contact-input--name"
              type="text"
              autoComplete="off"
              aria-label="Other: app name"
              placeholder="Snapchat"
              maxLength={MAX_CONTACT_LABEL}
              value={value.otherLabel}
              aria-invalid={errors.other ? true : undefined}
              aria-describedby={rowError("other")}
              onChange={(event) => set({ otherLabel: event.target.value })}
            />
            <input
              className="contact-input"
              type="text"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Other: username or link"
              placeholder="@yourname"
              maxLength={MAX_CONTACT_VALUE}
              value={value.otherValue}
              aria-invalid={errors.other ? true : undefined}
              aria-describedby={rowError("other")}
              onChange={(event) => set({ otherValue: event.target.value })}
            />
          </div>
          {errors.other && (
            <p id={rowError("other")} className="contact-error" role="alert">
              {errors.other}
            </p>
          )}
        </div>
      </div>
    </fieldset>
  );
}
