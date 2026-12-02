import { useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { errorMessage } from "../../api/client";
import { closeMyBusiness, updateMyProvider } from "../../api/providers";
import { useApi } from "../../hooks/useApi";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import type {
  AvailabilityBlock,
  MyProviderProfile,
  MyService,
} from "../../types/provider";
import ConfirmDialog from "../ConfirmDialog";
import ProfilePhoto from "../ProfilePhoto";
import ProviderProfileForm from "../ProviderProfileForm";
import { MenuRow, MenuRows } from "./Screen";
import {
  SECTION_IDS,
  SECTION_TITLES,
  businessStatusText,
  isAcceptingBookings,
  locationSearch,
  openedFrom,
  type SectionId,
} from "./sections";

type OnProfileChange = (profile: MyProviderProfile) => void;

// PATCH answers don't include the rating fields; keep the ones we have.
function useMerge(
  profile: MyProviderProfile,
  onProfileChange: OnProfileChange,
) {
  return (updated: MyProviderProfile) =>
    onProfileChange({
      ...profile,
      ...updated,
      rating_avg: profile.rating_avg,
      review_count: profile.review_count,
    });
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// The Business screen: one row per section, each opening its own screen.
export function BusinessMenu({
  profile,
  services,
  blocks,
}: {
  profile: MyProviderProfile;
  services: MyService[];
  blocks: AvailabilityBlock[];
}) {
  const meta: Record<SectionId, string | undefined> = {
    services:
      services.length > 0 ? plural(services.length, "service") : "None yet",
    hours: blocks.length > 0 ? undefined : "Not set",
    profile: undefined,
    status: businessStatusText(profile),
  };
  return (
    <MenuRows label="Business">
      {SECTION_IDS.map((section) => (
        <MenuRow
          key={section}
          id={`dash-row-business-${section}`}
          search={locationSearch({ view: "business", section })}
          state={openedFrom({ view: "business", section: null })}
          label={SECTION_TITLES[section]}
          meta={meta[section]}
        />
      ))}
    </MenuRows>
  );
}

// Business > Profile: photo, then the whole profile form.
export function ProfileSection({
  profile,
  onProfileChange,
}: {
  profile: MyProviderProfile;
  onProfileChange: OnProfileChange;
}) {
  const api = useApi();
  const merge = useMerge(profile, onProfileChange);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <>
      <ProfilePhoto profile={profile} onProfileChange={merge} />
      <p className="dash-notice" role="status">
        {notice}
      </p>
      {/* Every saved field goes in `initial`: what's left out is saved
          as empty. */}
      <ProviderProfileForm
        submitLabel="Save profile"
        initial={{
          business_name: profile.business_name ?? "",
          bio: profile.bio ?? "",
          instagram_handle: profile.instagram_handle ?? "",
          campus_area: profile.campus_area,
          payment_methods: profile.payment_methods ?? [],
          contact_methods: profile.contact_methods ?? [],
          work_address: profile.work_address ?? "",
          is_address_public: profile.is_address_public ?? false,
        }}
        onSubmit={async (input) => {
          setNotice(null);
          merge(await updateMyProvider(api, input));
          setNotice("Profile saved.");
        }}
      />
    </>
  );
}

// Business > Business status: the "Accepting bookings" switch (pause),
// then the Danger zone, collapsed.
export function StatusSection({
  profile,
  onProfileChange,
}: {
  profile: MyProviderProfile;
  onProfileChange: OnProfileChange;
}) {
  return (
    <>
      <AcceptingSwitch profile={profile} onProfileChange={onProfileChange} />
      <DangerZone profile={profile} onProfileChange={onProfileChange} />
    </>
  );
}

// The one on/off switch. Off = paused (hidden from the feed, no new
// bookings). Turning it on also clears the older is_accepting_bookings
// flag, so nobody is stuck with bookings off.
function AcceptingSwitch({
  profile,
  onProfileChange,
}: {
  profile: MyProviderProfile;
  onProfileChange: OnProfileChange;
}) {
  const api = useApi();
  const merge = useMerge(profile, onProfileChange);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);
  const on = isAcceptingBookings(profile);

  async function toggle() {
    if (runningRef.current) return;
    runningRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const input = on
        ? { is_paused: true }
        : { is_paused: false, is_accepting_bookings: true };
      merge(await updateMyProvider(api, input));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      runningRef.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="dash-status-block">
      <div className="dash-switch-row">
        <div>
          <p className="dash-switch-label" id="dash-accepting-label">
            Accepting bookings
          </p>
          <p className="dash-switch-help" id="dash-accepting-help">
            {on
              ? "Clients can find and book you."
              : "Paused: hidden from the feed, no new bookings. Existing bookings stay."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          className="dash-switch"
          aria-checked={on}
          aria-labelledby="dash-accepting-label"
          aria-describedby="dash-accepting-help"
          onClick={() => void toggle()}
          disabled={saving}
        >
          <span className="dash-switch-track" aria-hidden="true">
            <span className="dash-switch-thumb" />
          </span>
          <span className="dash-switch-text" aria-hidden="true">
            {on ? "On" : "Off"}
          </span>
        </button>
      </div>
      {error && (
        <p className="dash-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// Collapsed by default: Shut down (typed confirmation) and a way to the
// Account page, which owns Delete my account.
function DangerZone({
  profile,
  onProfileChange,
}: {
  profile: MyProviderProfile;
  onProfileChange: OnProfileChange;
}) {
  const api = useApi();
  const merge = useMerge(profile, onProfileChange);
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const [shuttingDown, setShuttingDown] = useState(false);
  const shutDownButton = useRef<HTMLButtonElement>(null);
  const { refresh } = useCurrentUser();
  const navigate = useNavigate();

  return (
    <section className="dash-danger" aria-labelledby={`${bodyId}-toggle`}>
      <h2 className="dash-danger-heading">
        <button
          type="button"
          id={`${bodyId}-toggle`}
          className="dash-danger-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
        >
          Danger zone
          <span className="dash-row-chevron" aria-hidden="true" />
        </button>
      </h2>
      <div id={bodyId} className="dash-danger-body" hidden={!open}>
        <div className="dash-danger-row">
          <div>
            <p className="dash-danger-label">Shut down my business</p>
            <p className="dash-switch-help">
              Cancels all bookings. You can reopen later.
            </p>
          </div>
          <button
            ref={shutDownButton}
            type="button"
            className="dash-button dash-button--danger"
            onClick={() => setShuttingDown(true)}
          >
            Shut down
          </button>
        </div>

        <Link to="/account" className="dash-danger-row dash-danger-link">
          <span>
            <span className="dash-danger-label">Delete my account</span>
            <span className="dash-switch-help">
              Done from your Account page.
            </span>
          </span>
          <span className="dash-row-chevron" aria-hidden="true" />
        </Link>
      </div>

      {shuttingDown && (
        <ConfirmDialog
          title="Shut down your business?"
          confirmLabel="Shut down"
          cancelLabel="Keep it open"
          confirmWord="SHUT DOWN"
          danger
          onConfirm={async () => {
            merge(await closeMyBusiness(api));
            // Picks up business_closed, which hides the Dashboard link.
            await refresh();
            navigate("/account", { replace: true });
          }}
          onClose={() => {
            setShuttingDown(false);
            shutDownButton.current?.focus();
          }}
        >
          <p>
            Your profile is hidden and open bookings are cancelled. You have 7
            days to reopen. After that, your business is deleted for good.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
