import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { ApiError } from "../api/client";
import { createProvider } from "../api/providers";
import HoursEditor from "../components/HoursEditor";
import LoadingScreen from "../components/LoadingScreen";
import ProviderProfileForm from "../components/ProviderProfileForm";
import ServicesManager from "../components/ServicesManager";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";
import "../styles/become.css";
import type { MyService } from "../types/provider";

const STEPS = [
  { id: "profile", label: "Profile" },
  { id: "services", label: "Services" },
  { id: "hours", label: "Hours" },
] as const;

type Step = (typeof STEPS)[number]["id"];

// /become-a-provider: a three-step setup (profile, services, hours), then
// the dashboard. People who are already providers go straight to the
// dashboard.
export default function BecomeProviderPage() {
  const api = useApi();
  const navigate = useNavigate();
  const { user, loading, refresh } = useCurrentUser();
  const [step, setStep] = useState<Step>("profile");
  // True once this page created the profile, so the "already a provider"
  // redirect doesn't fire halfway through setup.
  const [created, setCreated] = useState(false);
  const [services, setServices] = useState<MyService[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Move focus to the new step's heading so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  if (loading) {
    return <LoadingScreen />;
  }
  if (user?.is_provider && !created) {
    return <Navigate to="/dashboard" replace />;
  }

  const stepIndex = STEPS.findIndex((item) => item.id === step);
  const hasActiveService = services.some((service) => service.is_active);

  return (
    <div className="become">
      <header className="become-header">
        <p className="become-eyebrow">Become a provider</p>
        <ol className="become-steps" aria-label="Setup steps">
          {STEPS.map((item, index) => (
            <li
              key={item.id}
              className={`become-step${index < stepIndex ? " become-step--done" : ""}`}
              aria-current={item.id === step ? "step" : undefined}
            >
              <span className="become-step-number" aria-hidden="true">
                {index < stepIndex ? "✓" : index + 1}
              </span>
              <span>{item.label}</span>
              {index < stepIndex && (
                <span className="become-visually-hidden"> (done)</span>
              )}
            </li>
          ))}
        </ol>
      </header>

      {step === "profile" && (
        <section className="become-panel" aria-labelledby="become-title">
          <h1
            id="become-title"
            className="become-title"
            ref={headingRef}
            tabIndex={-1}
          >
            Set up your profile
          </h1>
          <p className="become-lead">
            This is what UB students see when they find you on Browse.
          </p>
          <ProviderProfileForm
            submitLabel="Create profile"
            onSubmit={async (input) => {
              try {
                await createProvider(api, input);
              } catch (err) {
                // Already a provider (another tab, or an earlier try):
                // nothing to create, so carry on to the dashboard.
                if (err instanceof ApiError && err.status === 409) {
                  await refresh();
                  navigate("/dashboard", { replace: true });
                  return;
                }
                throw err;
              }
              setCreated(true);
              // Picks up is_provider = true, so the nav shows Dashboard and
              // provider-only pages work right away.
              await refresh();
              setStep("services");
            }}
          />
        </section>
      )}

      {step === "services" && (
        <section className="become-panel" aria-labelledby="become-title">
          <h1
            id="become-title"
            className="become-title"
            ref={headingRef}
            tabIndex={-1}
          >
            Add your services
          </h1>
          <p className="become-lead">
            Pick a category, then add what you offer in it. You can add as many
            categories and services as you like, and change them later from your
            dashboard.
          </p>
          <ServicesManager services={services} onChange={setServices} />
          <div className="become-footer">
            {!hasActiveService && (
              <p className="become-hint" id="become-services-hint">
                Add at least one service to continue.
              </p>
            )}
            <button
              type="button"
              className="become-button"
              onClick={() => setStep("hours")}
              disabled={!hasActiveService}
              aria-describedby={
                hasActiveService ? undefined : "become-services-hint"
              }
            >
              Continue
            </button>
          </div>
        </section>
      )}

      {step === "hours" && (
        <section className="become-panel" aria-labelledby="become-title">
          <h1
            id="become-title"
            className="become-title"
            ref={headingRef}
            tabIndex={-1}
          >
            Set your weekly hours
          </h1>
          <p className="become-lead">
            Students can only book you during these hours. Without hours, you
            won't get bookings.
          </p>
          <HoursEditor
            initialBlocks={[]}
            saveLabel="Save and finish"
            onSaved={() => navigate("/dashboard", { replace: true })}
            extraActions={
              <button
                type="button"
                className="become-button become-button--outline"
                onClick={() => navigate("/dashboard", { replace: true })}
              >
                Skip for now
              </button>
            }
          />
        </section>
      )}
    </div>
  );
}
