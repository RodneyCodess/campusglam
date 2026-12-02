import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { ApiError, errorMessage } from "../api/client";
import { createProvider, updateMyProvider } from "../api/providers";
import HoursEditor from "../components/HoursEditor";
import LoadingScreen from "../components/LoadingScreen";
import NewProfilePhoto from "../components/NewProfilePhoto";
import ServicesManager from "../components/ServicesManager";
import {
  AboutFields,
  MoreOptions,
  ReachFields,
} from "../components/become/ProfileFields";
import {
  ABOUT_FIELDS,
  MORE_FIELDS,
  checkProfile,
  pickErrors,
  profileValues,
  type FieldErrors,
  type SetProfileField,
} from "../components/become/profileValues";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { PROFILE_PHOTO_PATHS, uploadPreparedPhoto } from "../lib/photos";
import "../styles/become.css";
import type { MyService } from "../types/provider";

const STEPS = [
  {
    title: "Set up your profile",
    lead: "This is what clients see on Browse.",
  },
  { title: "How clients reach you", lead: null },
  {
    title: "Add your services",
    lead: "Pick a category, then add your services.",
  },
  {
    title: "Set your weekly hours",
    lead: "Clients can only book you during these hours.",
  },
] as const;

// /become-a-provider: four short steps, then the dashboard.
//   1. Photo, business name, bio (kept in the page).
//   2. Contacts, campus area, work address, "More options". Next creates
//      the profile (or updates it, after Back), then uploads the photo.
//   3. Services (saved as they're added; needs the profile).
//   4. Weekly hours.
// Every step stays mounted once reached, so Back never loses anything.
// People who are already providers go straight to the dashboard.
export default function BecomeProviderPage() {
  const api = useApi();
  const navigate = useNavigate();
  const id = useId();
  const { user, loading, refresh } = useCurrentUser();
  const [step, setStep] = useState(0);
  // The furthest step reached: steps up to it stay mounted.
  const [reached, setReached] = useState(0);
  const [values, setValues] = useState(() => profileValues());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // True once this page created the profile, so the "already a provider"
  // redirect doesn't fire halfway through setup, and step 2 updates
  // instead of creating again.
  const [created, setCreated] = useState(false);
  const [services, setServices] = useState<MyService[]>([]);
  // Optional profile photo: chosen (and cleaned) on step 1, kept in the
  // browser, uploaded once the profile exists.
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  // True when the upload failed: a notice shows on the services step.
  const [photoFailed, setPhotoFailed] = useState(false);
  const headingRefs = useRef<(HTMLHeadingElement | null)[]>([]);
  const firstRender = useRef(true);

  // Move focus to the new step's heading so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRefs.current[step]?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  if (loading) {
    return <LoadingScreen />;
  }
  // A shut-down business is reopened from Account, never created again.
  if (user?.business_closed && !created) {
    return <Navigate to="/account" replace />;
  }
  if (user?.is_provider && !created) {
    return <Navigate to="/dashboard" replace />;
  }

  // Only before the profile exists (and while its photo uploads).
  const canAddPhoto = (!created && !user?.is_provider) || uploadingPhoto;
  const hasActiveService = services.some((service) => service.is_active);

  const set: SetProfileField = (key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  function goTo(next: number) {
    setFormError(null);
    setStep(next);
    setReached((prev) => Math.max(prev, next));
  }

  function handleAboutSubmit(event: FormEvent) {
    event.preventDefault();
    if (photoBusy) return;
    const found = pickErrors(checkProfile(values).errors, ABOUT_FIELDS);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      setFormError("Check the highlighted fields.");
      return;
    }
    setErrors({});
    goTo(1);
  }

  async function handleReachSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    const { errors: found, input } = checkProfile(values);
    if (!input) {
      setErrors(found);
      setFormError("Check the highlighted fields.");
      if (MORE_FIELDS.some((field) => found[field])) setMoreOpen(true);
      // Step 1 is checked before this one, so this is only a safety net.
      if (ABOUT_FIELDS.some((field) => found[field])) goTo(0);
      return;
    }

    setErrors({});
    setFormError(null);
    setSaving(true);
    try {
      if (created) {
        // Came back with Back: save the changes.
        await updateMyProvider(api, input);
      } else {
        try {
          await createProvider(api, input);
        } catch (err) {
          // Already a provider (another tab, or an earlier try): nothing
          // to create, so carry on to the dashboard.
          if (err instanceof ApiError && err.status === 409) {
            await refresh();
            navigate("/dashboard", { replace: true });
            return;
          }
          throw err;
        }
        setCreated(true);

        // The profile exists, so the photo can go up now. A failed upload
        // never blocks setup: carry on and say so on the next step.
        if (photo) {
          setUploadingPhoto(true);
          try {
            await uploadPreparedPhoto(api, photo, PROFILE_PHOTO_PATHS);
            setPhotoFailed(false);
          } catch {
            setPhotoFailed(true);
          } finally {
            setUploadingPhoto(false);
            setPhoto(null);
          }
        }

        // Picks up is_provider = true, so the nav shows Dashboard and
        // provider-only pages work right away.
        await refresh();
      }
      goTo(2);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const fieldProps = { idPrefix: id, values, errors, set, disabled: saving };
  const total = STEPS.length;

  function heading(index: number) {
    const item = STEPS[index];
    return (
      <>
        <h1
          id={`${id}-title-${index}`}
          className="become-title"
          ref={(element) => {
            headingRefs.current[index] = element;
          }}
          tabIndex={-1}
        >
          {item.title}
        </h1>
        {item.lead && <p className="become-lead">{item.lead}</p>}
      </>
    );
  }

  function backButton(to: number) {
    return (
      <button
        type="button"
        className="become-back"
        onClick={() => goTo(to)}
        disabled={saving}
      >
        Back
      </button>
    );
  }

  const formErrorLine = (
    <p className="become-error" role="alert">
      {formError}
    </p>
  );

  return (
    <div className="become">
      <header className="become-header">
        <p className="become-eyebrow">Become a provider</p>
        <div className="become-progress">
          <p className="become-progress-text" id={`${id}-progress`}>
            Step {step + 1} of {total}
          </p>
          <div
            className="become-progress-track"
            role="progressbar"
            aria-labelledby={`${id}-progress`}
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={step + 1}
            aria-valuetext={`Step ${step + 1} of ${total}: ${STEPS[step].title}`}
          >
            <div
              className="become-progress-fill"
              style={{ width: `${((step + 1) / total) * 100}%` }}
            />
          </div>
        </div>
      </header>

      <section
        className="become-panel"
        aria-labelledby={`${id}-title-0`}
        hidden={step !== 0}
      >
        {heading(0)}
        <form className="become-form" onSubmit={handleAboutSubmit} noValidate>
          {canAddPhoto ? (
            <NewProfilePhoto
              name={values.business_name || user?.full_name || ""}
              photo={photo}
              onChange={setPhoto}
              onBusyChange={setPhotoBusy}
              uploading={uploadingPhoto}
              disabled={saving}
            />
          ) : (
            <p className="become-hint">
              Change your photo anytime in your dashboard.
            </p>
          )}
          <AboutFields {...fieldProps} />
          {step === 0 && formErrorLine}
          <div className="become-footer">
            <button
              type="submit"
              className="become-button"
              disabled={photoBusy || saving}
            >
              Next
            </button>
          </div>
        </form>
      </section>

      {reached >= 1 && (
        <section
          className="become-panel"
          aria-labelledby={`${id}-title-1`}
          hidden={step !== 1}
        >
          {heading(1)}
          <form className="become-form" onSubmit={handleReachSubmit} noValidate>
            <ReachFields {...fieldProps} />
            <MoreOptions
              {...fieldProps}
              open={moreOpen}
              onOpenChange={setMoreOpen}
            />
            {step === 1 && formErrorLine}
            <div className="become-footer">
              {backButton(0)}
              <button type="submit" className="become-button" disabled={saving}>
                {saving ? "Saving…" : "Next"}
              </button>
            </div>
          </form>
        </section>
      )}

      {reached >= 2 && (
        <section
          className="become-panel"
          aria-labelledby={`${id}-title-2`}
          hidden={step !== 2}
        >
          {heading(2)}
          {photoFailed && (
            <p className="become-notice" role="status">
              Couldn't upload your photo. Add it later in your dashboard.
            </p>
          )}
          <ServicesManager services={services} onChange={setServices} />
          <div className="become-footer">
            {backButton(1)}
            {!hasActiveService && (
              <p className="become-hint" id={`${id}-services-hint`}>
                Add a service to continue.
              </p>
            )}
            <button
              type="button"
              className="become-button"
              onClick={() => goTo(3)}
              disabled={!hasActiveService}
              aria-describedby={
                hasActiveService ? undefined : `${id}-services-hint`
              }
            >
              Next
            </button>
          </div>
        </section>
      )}

      {reached >= 3 && (
        <section
          className="become-panel"
          aria-labelledby={`${id}-title-3`}
          hidden={step !== 3}
        >
          {heading(3)}
          <HoursEditor
            initialBlocks={[]}
            showPreset
            saveLabel="Finish"
            onSaved={() => navigate("/dashboard", { replace: true })}
            extraActions={
              <>
                {backButton(2)}
                <button
                  type="button"
                  className="become-secondary"
                  onClick={() => navigate("/dashboard", { replace: true })}
                >
                  Skip for now
                </button>
              </>
            }
          />
        </section>
      )}
    </div>
  );
}
