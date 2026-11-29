import { useId, useState } from "react";
import type { FormEvent } from "react";
import { errorMessage } from "../api/client";
import "../styles/profile-form.css";
import {
  CAMPUS_AREAS,
  CAMPUS_AREA_LABELS,
  type CampusArea,
  type ProviderInput,
} from "../types/provider";

// Same limits as the server (docs/api.md, Provider profiles).
const BUSINESS_NAME_MAX = 80;
const BIO_MAX = 500;
const INSTAGRAM_PATTERN = /^[A-Za-z0-9._]{1,30}$/;

export interface ProfileValues {
  business_name: string;
  bio: string;
  instagram_handle: string;
  campus_area: CampusArea | null;
}

type FieldErrors = Partial<Record<keyof ProfileValues, string>>;

interface ProviderProfileFormProps {
  initial?: Partial<ProfileValues>;
  submitLabel: string;
  // Called with the cleaned values. Throw to show the error in the form.
  onSubmit: (
    input: Required<Omit<ProviderInput, "is_accepting_bookings">>,
  ) => Promise<void>;
}

// Business name, bio, Instagram and campus area. Used by "Become a
// provider" (create) and the dashboard's Profile tab (edit).
export default function ProviderProfileForm({
  initial = {},
  submitLabel,
  onSubmit,
}: ProviderProfileFormProps) {
  const id = useId();
  const [values, setValues] = useState<ProfileValues>({
    business_name: initial.business_name ?? "",
    bio: initial.bio ?? "",
    instagram_handle: initial.instagram_handle ?? "",
    campus_area: initial.campus_area ?? null,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function set<K extends keyof ProfileValues>(key: K, value: ProfileValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const businessName = values.business_name.trim();
    const bio = values.bio.trim();
    const handle = values.instagram_handle.trim().replace(/^@/, "");
    const found: FieldErrors = {};
    if (businessName === "") found.business_name = "Add a business name.";
    if (bio === "") found.bio = "Add a short bio.";
    if (handle !== "" && !INSTAGRAM_PATTERN.test(handle)) {
      found.instagram_handle =
        "Use letters, numbers, dots and underscores (up to 30).";
    }
    if (values.campus_area === null) {
      found.campus_area = "Pick where you work.";
    }
    if (Object.keys(found).length > 0) {
      setErrors(found);
      setFormError("Check the highlighted fields.");
      return;
    }

    setErrors({});
    setFormError(null);
    setSaving(true);
    try {
      await onSubmit({
        business_name: businessName,
        bio,
        instagram_handle: handle || null,
        campus_area: values.campus_area,
      });
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const errorId = (field: keyof ProfileValues) =>
    errors[field] ? `${id}-${field}-error` : undefined;

  return (
    <form className="pform" onSubmit={handleSubmit} noValidate>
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
          value={values.business_name}
          onChange={(event) => set("business_name", event.target.value)}
          aria-invalid={errors.business_name ? true : undefined}
          aria-describedby={errorId("business_name")}
        />
        {errors.business_name && (
          <p id={errorId("business_name")} className="pform-field-error">
            {errors.business_name}
          </p>
        )}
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
          placeholder="What you do, your style, where you work"
          value={values.bio}
          onChange={(event) => set("bio", event.target.value)}
          aria-invalid={errors.bio ? true : undefined}
          aria-describedby={errorId("bio")}
        />
        {errors.bio && (
          <p id={errorId("bio")} className="pform-field-error">
            {errors.bio}
          </p>
        )}
      </div>

      <div className="pform-field">
        <label htmlFor={`${id}-instagram`} className="pform-label">
          Instagram (optional)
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
            value={values.instagram_handle}
            onChange={(event) => set("instagram_handle", event.target.value)}
            aria-invalid={errors.instagram_handle ? true : undefined}
            aria-describedby={errorId("instagram_handle")}
          />
        </div>
        {errors.instagram_handle && (
          <p id={errorId("instagram_handle")} className="pform-field-error">
            {errors.instagram_handle}
          </p>
        )}
      </div>

      <fieldset
        className="pform-field pform-fieldset"
        aria-describedby={errorId("campus_area")}
      >
        <legend className="pform-label">Campus area</legend>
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
              <span>{CAMPUS_AREA_LABELS[area]}</span>
            </label>
          ))}
        </div>
        {errors.campus_area && (
          <p id={errorId("campus_area")} className="pform-field-error">
            {errors.campus_area}
          </p>
        )}
      </fieldset>

      <p className="pform-error" role="alert">
        {formError}
      </p>

      <div className="pform-actions">
        <button type="submit" className="pform-button" disabled={saving}>
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
