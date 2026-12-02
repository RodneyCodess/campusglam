import { CAMPUS_AREAS, CAMPUS_AREA_CHOICES } from "../../types/provider";
import ContactRows from "../ContactRows";
import PaymentMethodsEditor from "../PaymentMethodsEditor";
import "../../styles/profile-form.css";
import {
  BIO_MAX,
  BUSINESS_NAME_MAX,
  WORK_ADDRESS_MAX,
  type FieldErrors,
  type ProfileValues,
  type SetProfileField,
  type TextField,
} from "./profileValues";

// The provider profile fields in three groups, so "Become a provider" can
// show them on separate steps and the dashboard can show them all in one
// form. The values and checks live in profileValues.ts.

interface FieldsProps {
  // Prefix for element ids (from useId), unique per form.
  idPrefix: string;
  values: ProfileValues;
  errors: FieldErrors;
  set: SetProfileField;
  disabled?: boolean;
}

function errorIdFor(
  idPrefix: string,
  errors: FieldErrors,
  field: TextField,
): string | undefined {
  return errors[field] ? `${idPrefix}-${field}-error` : undefined;
}

function describedBy(...ids: (string | undefined)[]): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}

function FieldError({
  idPrefix,
  errors,
  field,
}: {
  idPrefix: string;
  errors: FieldErrors;
  field: TextField;
}) {
  if (!errors[field]) return null;
  return (
    <p id={errorIdFor(idPrefix, errors, field)} className="pform-field-error">
      {errors[field]}
    </p>
  );
}

// Business name and bio.
export function AboutFields({
  idPrefix: id,
  values,
  errors,
  set,
  disabled = false,
}: FieldsProps) {
  return (
    <div className="pform-group">
      <div className="pform-field">
        <label htmlFor={`${id}-name`} className="pform-label">
          Business name
        </label>
        <input
          id={`${id}-name`}
          className="pform-input"
          type="text"
          maxLength={BUSINESS_NAME_MAX}
          placeholder="Fades by Jordan"
          autoComplete="organization"
          disabled={disabled}
          value={values.business_name}
          onChange={(event) => set("business_name", event.target.value)}
          aria-invalid={errors.business_name ? true : undefined}
          aria-describedby={errorIdFor(id, errors, "business_name")}
        />
        <FieldError idPrefix={id} errors={errors} field="business_name" />
      </div>

      <div className="pform-field">
        <div className="pform-label-row">
          <label htmlFor={`${id}-bio`} className="pform-label">
            Bio
          </label>
          <span className="pform-counter" aria-hidden="true">
            {values.bio.length}/{BIO_MAX}
          </span>
        </div>
        <textarea
          id={`${id}-bio`}
          className="pform-input pform-textarea"
          rows={4}
          maxLength={BIO_MAX}
          placeholder="What you do and your style"
          disabled={disabled}
          value={values.bio}
          onChange={(event) => set("bio", event.target.value)}
          aria-invalid={errors.bio ? true : undefined}
          aria-describedby={errorIdFor(id, errors, "bio")}
        />
        <FieldError idPrefix={id} errors={errors} field="bio" />
      </div>
    </div>
  );
}

// Contacts, campus area and work address (Public / Private).
export function ReachFields({
  idPrefix: id,
  values,
  errors,
  set,
  disabled = false,
}: FieldsProps) {
  const addressHelpId = `${id}-address-help`;
  return (
    <div className="pform-group">
      <div className="pform-field">
        <ContactRows
          value={values.contact_methods}
          onChange={(next) => set("contact_methods", next)}
          heading="Contact"
          help="Clients get these after you accept, plus your UB email."
          errors={errors.contact_methods}
          disabled={disabled}
          headingClassName="pform-label pform-label--section"
        />
      </div>

      <fieldset
        className="pform-field pform-fieldset"
        disabled={disabled}
        aria-describedby={errorIdFor(id, errors, "campus_area")}
      >
        <legend className="pform-label pform-label--section">
          Campus area
        </legend>
        <div className="pform-options">
          {CAMPUS_AREAS.map((area) => (
            <label key={area} className="pform-option">
              <input
                type="radio"
                name={`${id}-area`}
                value={area}
                checked={values.campus_area === area}
                onChange={() => set("campus_area", area)}
              />
              <span>{CAMPUS_AREA_CHOICES[area]}</span>
            </label>
          ))}
        </div>
        <FieldError idPrefix={id} errors={errors} field="campus_area" />
      </fieldset>

      <div className="pform-field">
        <label
          htmlFor={`${id}-address`}
          className="pform-label pform-label--section"
        >
          Work address (optional)
        </label>
        <input
          id={`${id}-address`}
          className="pform-input"
          type="text"
          maxLength={WORK_ADDRESS_MAX}
          placeholder="Building and room, or street"
          autoComplete="off"
          disabled={disabled}
          value={values.work_address}
          onChange={(event) => set("work_address", event.target.value)}
          aria-invalid={errors.work_address ? true : undefined}
          aria-describedby={errorIdFor(id, errors, "work_address")}
        />
        <FieldError idPrefix={id} errors={errors} field="work_address" />
      </div>

      <fieldset
        className="pform-field pform-fieldset"
        disabled={disabled}
        aria-describedby={addressHelpId}
      >
        <legend className="pform-label pform-label--section">
          Who sees the address
        </legend>
        <p id={addressHelpId} className="pform-help pform-help--under-label">
          Only clients with a confirmed booking see it.
        </p>
        <div className="pform-options">
          <label className="pform-option">
            <input
              type="radio"
              name={`${id}-address-visibility`}
              value="private"
              checked={!values.is_address_public}
              onChange={() => set("is_address_public", false)}
            />
            <span>Private</span>
          </label>
          <label className="pform-option">
            <input
              type="radio"
              name={`${id}-address-visibility`}
              value="public"
              checked={values.is_address_public}
              onChange={() => set("is_address_public", true)}
            />
            <span>Public</span>
          </label>
        </div>
      </fieldset>
    </div>
  );
}

interface MoreOptionsProps extends FieldsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// "More options": portfolio Instagram and how clients can pay.
export function MoreOptions({
  idPrefix: id,
  values,
  errors,
  set,
  disabled = false,
  open,
  onOpenChange,
}: MoreOptionsProps) {
  const instagramHelpId = `${id}-instagram-help`;
  return (
    <details
      className="pform-more"
      open={open}
      onToggle={(event) => onOpenChange(event.currentTarget.open)}
    >
      <summary className="pform-more-summary">More options</summary>
      <div className="pform-group pform-more-body">
        <div className="pform-field">
          <label htmlFor={`${id}-instagram`} className="pform-label">
            Portfolio Instagram (optional)
          </label>
          <div className="pform-affix">
            <span className="pform-affix-text" aria-hidden="true">
              @
            </span>
            <input
              id={`${id}-instagram`}
              className="pform-input pform-input--prefixed"
              type="text"
              maxLength={31}
              placeholder="yourhandle"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={disabled}
              value={values.instagram_handle}
              onChange={(event) => set("instagram_handle", event.target.value)}
              aria-invalid={errors.instagram_handle ? true : undefined}
              aria-describedby={describedBy(
                instagramHelpId,
                errorIdFor(id, errors, "instagram_handle"),
              )}
            />
          </div>
          <p id={instagramHelpId} className="pform-help">
            Shown on your public profile.
          </p>
          <FieldError idPrefix={id} errors={errors} field="instagram_handle" />
        </div>

        <div className="pform-field">
          <PaymentMethodsEditor
            value={values.payment_methods}
            onChange={(next) => set("payment_methods", next)}
            legend="How clients can pay"
            errors={errors.payment_methods}
            disabled={disabled}
          />
          <p className="pform-help">
            Clients see which ones you take. Your names and numbers show only
            after you accept a booking.
          </p>
        </div>
      </div>
    </details>
  );
}
