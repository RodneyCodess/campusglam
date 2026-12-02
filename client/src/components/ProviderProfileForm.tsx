import { useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { errorMessage } from "../api/client";
import "../styles/profile-form.css";
import { AboutFields, MoreOptions, ReachFields } from "./become/ProfileFields";
import {
  MORE_FIELDS,
  checkProfile,
  profileValues,
  type FieldErrors,
  type ProfileInitial,
  type ProfileSubmit,
  type SetProfileField,
} from "./become/profileValues";

interface ProviderProfileFormProps {
  // Saved values. Pass payment_methods, contact_methods, work_address and
  // is_address_public too: what's left out is saved as empty.
  initial?: ProfileInitial;
  submitLabel: string;
  // Extra content at the top of the form (e.g. a photo picker). Gets the
  // business name as typed and whether the form is saving.
  renderTop?: (state: { businessName: string; saving: boolean }) => ReactNode;
  // True to hold the submit button (e.g. while a chosen photo is read).
  busy?: boolean;
  // Called with the cleaned values. Throw to show the error in the form.
  onSubmit: (input: ProfileSubmit) => Promise<void>;
}

// The whole provider profile in one form: name and bio; contacts, campus
// area and work address; then rarer fields under "More options". Used by
// the dashboard's Profile tab. "Become a provider" shows the same field
// groups (components/become/ProfileFields.tsx) on separate steps.
export default function ProviderProfileForm({
  initial = {},
  submitLabel,
  renderTop,
  busy = false,
  onSubmit,
}: ProviderProfileFormProps) {
  const id = useId();
  const [values, setValues] = useState(() => profileValues(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Open from the start when one of its fields is already filled in.
  const [moreOpen, setMoreOpen] = useState(
    () =>
      Boolean(initial.instagram_handle?.trim()) ||
      (initial.payment_methods?.length ?? 0) > 0,
  );

  const set: SetProfileField = (key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving || busy) return;

    const { errors: found, input } = checkProfile(values);
    if (!input) {
      setErrors(found);
      if (MORE_FIELDS.some((field) => found[field])) setMoreOpen(true);
      setFormError("Check the highlighted fields.");
      return;
    }

    setErrors({});
    setFormError(null);
    setSaving(true);
    try {
      await onSubmit(input);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const fieldProps = {
    idPrefix: id,
    values,
    errors,
    set,
    disabled: saving,
  };

  return (
    <form className="pform" onSubmit={handleSubmit} noValidate>
      {renderTop?.({ businessName: values.business_name, saving })}

      <AboutFields {...fieldProps} />
      <ReachFields {...fieldProps} />
      <MoreOptions {...fieldProps} open={moreOpen} onOpenChange={setMoreOpen} />

      <p className="pform-error" role="alert">
        {formError}
      </p>

      <div className="pform-actions">
        <button
          type="submit"
          className="pform-button"
          disabled={saving || busy}
        >
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
