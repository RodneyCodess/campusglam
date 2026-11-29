import { useId, useState } from "react";
import type { FormEvent } from "react";
import { errorMessage } from "../api/client";
import { createService, updateService } from "../api/services";
import { useApi } from "../hooks/useApi";
import {
  AUDIENCE_LABELS,
  AUDIENCE_OPTIONS,
  CATEGORY_ORDER,
  CATEGORY_LABELS,
  SUGGESTED_SERVICES,
  categoryLabel,
  isServiceCategory,
} from "../lib/categories";
import "../styles/services.css";
import type {
  MyService,
  ServiceAudience,
  ServiceInput,
} from "../types/provider";

// Same limits as the server (docs/api.md, Services).
const TITLE_MAX = 80;
const DESCRIPTION_MAX = 1000;
const PRICE_MAX = 1000;
const DURATION_MIN = 5;
const DURATION_MAX = 480;

type FieldErrors = Partial<Record<"title" | "price" | "duration", string>>;

interface ServiceFormProps {
  // The section this form belongs to. Edits can move a service to another
  // category.
  category: string;
  // Leave out to add a new service.
  service?: MyService;
  onSaved: (service: MyService) => void;
  onCancel: () => void;
}

// Add or edit one service: title (with quick-pick names), price, duration,
// optional description, and who it's for (haircuts only).
export default function ServiceForm({
  category: initialCategory,
  service,
  onSaved,
  onCancel,
}: ServiceFormProps) {
  const api = useApi();
  const id = useId();
  const [category, setCategory] = useState(
    service?.category ?? initialCategory,
  );
  const [title, setTitle] = useState(service?.title ?? "");
  const [price, setPrice] = useState(
    service ? String(Number(service.price)) : "",
  );
  const [duration, setDuration] = useState(
    service ? String(service.duration_min) : "",
  );
  const [description, setDescription] = useState(service?.description ?? "");
  const [audience, setAudience] = useState<ServiceAudience>(
    service?.audience ?? "all",
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isHaircut = category === "haircut";
  const suggestions = isServiceCategory(category)
    ? SUGGESTED_SERVICES[category]
    : [];

  function validate(): { input: ServiceInput } | { errors: FieldErrors } {
    const found: FieldErrors = {};
    const cleanTitle = title.trim();
    if (cleanTitle === "") found.title = "Add a name for this service.";
    else if (cleanTitle.length > TITLE_MAX)
      found.title = `Keep the name to ${TITLE_MAX} characters or fewer.`;

    const priceText = price.trim().replace(/^\$/, "");
    const priceValue = Number(priceText);
    if (priceText === "") found.price = "Add a price.";
    else if (!/^\d+(\.\d{1,2})?$/.test(priceText))
      found.price = "Enter a price like 25 or 19.99.";
    else if (priceValue <= 0) found.price = "Price must be more than $0.";
    else if (priceValue > PRICE_MAX)
      found.price = `Price must be $${PRICE_MAX} or less.`;

    const durationValue = Number(duration);
    if (duration.trim() === "") found.duration = "Add how long it takes.";
    else if (
      !Number.isInteger(durationValue) ||
      durationValue < DURATION_MIN ||
      durationValue > DURATION_MAX
    )
      found.duration = `Use whole minutes from ${DURATION_MIN} to ${DURATION_MAX}.`;

    if (Object.keys(found).length > 0) return { errors: found };
    return {
      input: {
        category,
        title: cleanTitle,
        price: priceValue,
        duration_min: durationValue,
        description: description.trim() || null,
        // Only haircuts ask who they're for; everything else is for everyone.
        audience: isHaircut ? audience : "all",
      },
    };
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const result = validate();
    if ("errors" in result) {
      setErrors(result.errors);
      setFormError("Check the highlighted fields.");
      return;
    }
    setErrors({});
    setFormError(null);
    setSaving(true);
    try {
      if (service) {
        const updated = await updateService(api, service.id, result.input);
        onSaved({ ...updated, images: service.images });
      } else {
        const { description: text, ...rest } = result.input;
        // A new service with no description just leaves it out.
        onSaved(
          await createService(
            api,
            text ? { ...rest, description: text } : rest,
          ),
        );
      }
    } catch (err) {
      setFormError(errorMessage(err));
      setSaving(false);
    }
  }

  const describedBy = (field: keyof FieldErrors) =>
    errors[field] ? `${id}-${field}-error` : undefined;

  return (
    <form className="svc-form" onSubmit={handleSubmit} noValidate>
      <p className="svc-form-title">
        {service
          ? `Edit ${service.title}`
          : `New ${categoryLabel(category).toLowerCase()} service`}
      </p>

      {service && (
        <div className="svc-field">
          <label htmlFor={`${id}-category`} className="svc-label">
            Category
          </label>
          <select
            id={`${id}-category`}
            className="svc-input"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {CATEGORY_ORDER.map((value) => (
              <option key={value} value={value}>
                {CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="svc-field">
        <label htmlFor={`${id}-title`} className="svc-label">
          Service name
        </label>
        {suggestions.length > 0 && (
          <div className="svc-chips" role="group" aria-label="Suggested names">
            {suggestions.map((name) => (
              <button
                key={name}
                type="button"
                className="svc-chip"
                aria-pressed={title.trim() === name}
                onClick={() => {
                  setTitle(name);
                  setErrors((prev) => ({ ...prev, title: undefined }));
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <input
          id={`${id}-title`}
          className="svc-input"
          type="text"
          maxLength={TITLE_MAX}
          placeholder="Pick one above or type your own"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={describedBy("title")}
        />
        {errors.title && (
          <p id={`${id}-title-error`} className="svc-field-error">
            {errors.title}
          </p>
        )}
      </div>

      <div className="svc-row">
        <div className="svc-field">
          <label htmlFor={`${id}-price`} className="svc-label">
            Price
          </label>
          <div className="svc-affix">
            <span className="svc-affix-text" aria-hidden="true">
              $
            </span>
            <input
              id={`${id}-price`}
              className="svc-input svc-input--prefixed"
              type="text"
              inputMode="decimal"
              placeholder="25"
              autoComplete="off"
              maxLength={8}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              aria-invalid={errors.price ? true : undefined}
              aria-describedby={describedBy("price")}
            />
          </div>
          {errors.price && (
            <p id={`${id}-price-error`} className="svc-field-error">
              {errors.price}
            </p>
          )}
        </div>

        <div className="svc-field">
          <label htmlFor={`${id}-duration`} className="svc-label">
            Duration (minutes)
          </label>
          <input
            id={`${id}-duration`}
            className="svc-input"
            type="number"
            inputMode="numeric"
            min={DURATION_MIN}
            max={DURATION_MAX}
            step={5}
            placeholder="45"
            value={duration}
            onChange={(event) => setDuration(event.target.value)}
            aria-invalid={errors.duration ? true : undefined}
            aria-describedby={describedBy("duration")}
          />
          {errors.duration && (
            <p id={`${id}-duration-error`} className="svc-field-error">
              {errors.duration}
            </p>
          )}
        </div>
      </div>

      {isHaircut && (
        <fieldset className="svc-field svc-fieldset">
          <legend className="svc-label">Who it's for</legend>
          <div className="svc-chips">
            {AUDIENCE_OPTIONS.map((value) => (
              <label key={value} className="svc-radio">
                <input
                  type="radio"
                  name={`${id}-audience`}
                  value={value}
                  checked={audience === value}
                  onChange={() => setAudience(value)}
                />
                <span>{AUDIENCE_LABELS[value]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="svc-field">
        <label htmlFor={`${id}-description`} className="svc-label">
          Description (optional)
        </label>
        <textarea
          id={`${id}-description`}
          className="svc-input svc-textarea"
          rows={3}
          maxLength={DESCRIPTION_MAX}
          placeholder="What's included, how to prepare"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>

      <p className="svc-form-error" role="alert">
        {formError}
      </p>

      <div className="svc-form-actions">
        <button
          type="button"
          className="svc-button svc-button--outline"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
        <button type="submit" className="svc-button" disabled={saving}>
          {saving ? "Saving…" : service ? "Save changes" : "Add service"}
        </button>
      </div>
    </form>
  );
}
