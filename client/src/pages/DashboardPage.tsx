import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { errorMessage } from "../api/client";
import {
  changeAppointment,
  listIncomingAppointments,
  type AppointmentAction,
} from "../api/appointments";
import { getMyAvailability } from "../api/availability";
import { getMyProvider, updateMyProvider } from "../api/providers";
import { listMyServices } from "../api/services";
import ConfirmDialog from "../components/ConfirmDialog";
import HoursEditor from "../components/HoursEditor";
import LoadingScreen from "../components/LoadingScreen";
import ProfilePhoto from "../components/ProfilePhoto";
import ProviderProfileForm from "../components/ProviderProfileForm";
import ServicesManager from "../components/ServicesManager";
import { useApi } from "../hooks/useApi";
import {
  PROVIDER_LOCATION_LABELS,
  PROVIDER_STATUS_LABELS,
  hasEnded,
  hasStarted,
  loadAllWithStatus,
  loadPastPage,
  sortByStart,
} from "../lib/appointments";
import { formatPrice, formatTimeRange } from "../lib/format";
import "../styles/dashboard.css";
import type {
  AppointmentListParams,
  AvailabilityBlock,
  IncomingAppointment,
  MyProviderProfile,
  MyService,
} from "../types/provider";

const TABS = [
  { id: "requests", label: "Requests" },
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
  { id: "services", label: "Services" },
  { id: "hours", label: "Hours" },
  { id: "profile", label: "Profile" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function isTabId(value: string | null): value is TabId {
  return TABS.some((tab) => tab.id === value);
}

function byStartDesc(a: { start_at: string }, b: { start_at: string }) {
  return new Date(b.start_at).getTime() - new Date(a.start_at).getTime();
}

// /dashboard (providers only): booking requests, upcoming and past
// appointments, services, weekly hours and the profile.
export default function DashboardPage() {
  const api = useApi();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab: TabId = isTabId(rawTab) ? rawTab : "requests";

  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [profile, setProfile] = useState<MyProviderProfile | null>(null);
  const [services, setServices] = useState<MyService[]>([]);
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>([]);
  const [requests, setRequests] = useState<IncomingAppointment[]>([]);
  const [upcoming, setUpcoming] = useState<IncomingAppointment[]>([]);
  const [past, setPast] = useState<IncomingAppointment[]>([]);
  const [pastNext, setPastNext] = useState(0);
  const [pastHasMore, setPastHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const list = useCallback(
    (params: AppointmentListParams) => listIncomingAppointments(api, params),
    [api],
  );

  useEffect(() => {
    let stale = false;
    Promise.all([
      getMyProvider(api),
      listMyServices(api),
      getMyAvailability(api),
      loadAllWithStatus(list, "requested"),
      loadAllWithStatus(list, "confirmed"),
      loadPastPage(list, 0),
    ])
      .then(([me, myServices, hours, requested, confirmed, pastPage]) => {
        if (stale) return;
        setProfile(me);
        setServices(myServices);
        setBlocks(hours.blocks);
        setRequests(requested);
        setUpcoming(confirmed);
        setPast(pastPage.items);
        setPastNext(pastPage.nextOffset);
        setPastHasMore(pastPage.hasMore);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (stale) return;
        setLoadError(errorMessage(err));
        setStatus("error");
      });
    return () => {
      stale = true;
    };
  }, [api, list, attempt]);

  function selectTab(next: TabId) {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set("tab", next);
        return params;
      },
      { replace: true },
    );
  }

  async function loadMorePast() {
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await loadPastPage(list, pastNext);
      setPast((prev) => {
        const shown = new Set(prev.map((item) => item.id));
        return [...prev, ...page.items.filter((item) => !shown.has(item.id))];
      });
      setPastNext(page.nextOffset);
      setPastHasMore(page.hasMore);
    } catch (err) {
      setLoadMoreError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }

  // Runs a status change and moves the appointment to its new list.
  async function act(item: IncomingAppointment, action: AppointmentAction) {
    const updated = await changeAppointment(api, item.id, action);
    const moved = { ...item, status: updated.status };
    setRequests((prev) => prev.filter((other) => other.id !== item.id));
    setUpcoming((prev) => prev.filter((other) => other.id !== item.id));
    if (moved.status === "confirmed") {
      setUpcoming((prev) => sortByStart([...prev, moved]));
    } else {
      setPast((prev) => [moved, ...prev].sort(byStartDesc));
    }
  }

  if (status === "loading") {
    return <LoadingScreen />;
  }

  if (status === "error" || !profile) {
    return (
      <div className="dash">
        <h1 className="dash-title">Dashboard</h1>
        <div className="dash-message" role="alert">
          <p>Couldn't load your dashboard. {loadError}</p>
          <button
            type="button"
            className="dash-button"
            onClick={() => {
              setStatus("loading");
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const activeServices = services.filter((service) => service.is_active);
  const counts: Partial<Record<TabId, number>> = {
    requests: requests.length,
    upcoming: upcoming.length,
  };

  return (
    <div className="dash">
      <header className="dash-header">
        <div>
          <p className="dash-eyebrow">Dashboard</p>
          <h1 className="dash-title">
            {profile.business_name || "Your business"}
          </h1>
        </div>
        <Link to={`/providers/${profile.id}`} className="dash-link">
          View my public profile
        </Link>
      </header>

      <Checklist
        profile={profile}
        activeServiceCount={activeServices.length}
        hoursCount={blocks.length}
        onGo={selectTab}
      />

      <Tabs active={tab} counts={counts} onSelect={selectTab} />

      <div
        className="dash-panel"
        role="tabpanel"
        id={`dash-panel-${tab}`}
        aria-labelledby={`dash-tab-${tab}`}
        tabIndex={0}
      >
        {tab === "requests" && (
          <AppointmentList
            items={requests}
            empty="No new requests. They'll show up here when students book you."
            renderActions={(item) => <RequestActions item={item} onAct={act} />}
          />
        )}

        {tab === "upcoming" && (
          <AppointmentList
            items={upcoming}
            empty="No confirmed appointments coming up."
            renderActions={(item) => (
              <UpcomingActions item={item} onAct={act} />
            )}
          />
        )}

        {tab === "past" && (
          <>
            <AppointmentList
              items={past}
              empty={pastHasMore ? "" : "No past appointments yet."}
            />
            {loadMoreError && (
              <p className="dash-error" role="alert">
                {loadMoreError}
              </p>
            )}
            {pastHasMore && (
              <div className="dash-load-more">
                <button
                  type="button"
                  className="dash-button dash-button--outline"
                  onClick={() => void loadMorePast()}
                  disabled={loadingMore}
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              </div>
            )}
          </>
        )}

        {tab === "services" && (
          <>
            <h2 className="dash-panel-title">Services</h2>
            <ServicesManager services={services} onChange={setServices} />
          </>
        )}

        {tab === "hours" && (
          <>
            <h2 className="dash-panel-title">Weekly hours</h2>
            <HoursEditor initialBlocks={blocks} onSaved={setBlocks} />
          </>
        )}

        {tab === "profile" && (
          <ProfileTab profile={profile} onProfileChange={setProfile} />
        )}
      </div>
    </div>
  );
}

// "Profile, Services, Hours": what's done and what still stops bookings.
function Checklist({
  profile,
  activeServiceCount,
  hoursCount,
  onGo,
}: {
  profile: MyProviderProfile;
  activeServiceCount: number;
  hoursCount: number;
  onGo: (tab: TabId) => void;
}) {
  const items: { tab: TabId; label: string; done: boolean; todo: string }[] = [
    {
      tab: "profile",
      label: "Profile",
      done: Boolean(profile.bio && profile.business_name),
      todo: "Add a business name and bio.",
    },
    {
      tab: "services",
      label: "Services",
      done: activeServiceCount > 0,
      todo: "Add at least one service people can book.",
    },
    {
      tab: "hours",
      label: "Hours",
      done: hoursCount > 0,
      todo: "Set your weekly hours so students can pick a time.",
    },
  ];
  const allDone = items.every((item) => item.done);
  const missingBookings = !allDone || !profile.is_accepting_bookings;

  return (
    <section className="dash-checklist" aria-labelledby="dash-checklist-title">
      <h2 id="dash-checklist-title" className="dash-checklist-title">
        {missingBookings
          ? "Finish setting up to get bookings"
          : "You're all set to get bookings"}
      </h2>
      <ul className="dash-checklist-items">
        {items.map((item) => (
          <li
            key={item.tab}
            className={`dash-check${item.done ? " dash-check--done" : ""}`}
          >
            <span className="dash-check-mark" aria-hidden="true">
              {item.done ? "✓" : "!"}
            </span>
            <span className="dash-check-text">
              <span className="dash-check-label">
                {item.label}
                <span className="dash-visually-hidden">
                  {item.done ? ": done" : ": missing"}
                </span>
              </span>
              {!item.done && (
                <span className="dash-check-todo">{item.todo}</span>
              )}
            </span>
            {!item.done && (
              <button
                type="button"
                className="dash-check-go"
                onClick={() => onGo(item.tab)}
              >
                Set up{" "}
                <span className="dash-visually-hidden">{item.label}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {!profile.is_accepting_bookings && (
        <p className="dash-check-paused">
          You've paused bookings.{" "}
          <button
            type="button"
            className="dash-inline-button"
            onClick={() => onGo("profile")}
          >
            Turn bookings back on
          </button>
        </p>
      )}
    </section>
  );
}

// Tabs with arrow-key movement (WAI-ARIA tabs pattern).
function Tabs({
  active,
  counts,
  onSelect,
}: {
  active: TabId;
  counts: Partial<Record<TabId, number>>;
  onSelect: (tab: TabId) => void;
}) {
  const refs = useRef(new Map<TabId, HTMLButtonElement>());

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex((tab) => tab.id === active);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    const id = TABS[next].id;
    onSelect(id);
    refs.current.get(id)?.focus();
  }

  return (
    <div
      className="dash-tabs"
      role="tablist"
      aria-label="Dashboard sections"
      onKeyDown={handleKeyDown}
    >
      {TABS.map((tab) => {
        const count = counts[tab.id];
        return (
          <button
            key={tab.id}
            ref={(button) => {
              if (button) refs.current.set(tab.id, button);
              else refs.current.delete(tab.id);
            }}
            type="button"
            role="tab"
            id={`dash-tab-${tab.id}`}
            aria-selected={tab.id === active}
            aria-controls={`dash-panel-${tab.id}`}
            tabIndex={tab.id === active ? 0 : -1}
            className="dash-tab"
            onClick={() => onSelect(tab.id)}
          >
            {tab.label}
            {count !== undefined && count > 0 && (
              <span className="dash-tab-count">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function AppointmentList({
  items,
  empty,
  renderActions,
}: {
  items: IncomingAppointment[];
  empty: string;
  renderActions?: (item: IncomingAppointment) => ReactNode;
}) {
  if (items.length === 0) {
    return empty ? <p className="dash-empty">{empty}</p> : null;
  }
  return (
    <ul className="dash-list">
      {items.map((item) => (
        <li key={item.id} className="dash-card">
          <div className="dash-card-main">
            <div className="dash-card-top">
              <span className={`dash-status dash-status--${item.status}`}>
                {PROVIDER_STATUS_LABELS[item.status]}
              </span>
              <span className="dash-price">{formatPrice(item.price)}</span>
            </div>
            <h3 className="dash-card-title">{item.service.title}</h3>
            <p className="dash-card-client">{item.client.full_name}</p>
            <p className="dash-card-when">
              <time dateTime={item.start_at}>
                {formatTimeRange(item.start_at, item.end_at)}
              </time>
            </p>
            <p className="dash-card-where">
              {PROVIDER_LOCATION_LABELS[item.location_type]}
              {item.location_details ? ` · ${item.location_details}` : ""}
            </p>
            {item.client_notes && (
              <p className="dash-card-notes">
                <span className="dash-card-notes-label">Notes:</span>{" "}
                {item.client_notes}
              </p>
            )}
          </div>
          {renderActions?.(item)}
        </li>
      ))}
    </ul>
  );
}

type ActProps = {
  item: IncomingAppointment;
  onAct: (
    item: IncomingAppointment,
    action: AppointmentAction,
  ) => Promise<void>;
};

// Accept (before the start) and Decline (any time).
function RequestActions({ item, onAct }: ActProps) {
  const [working, setWorking] = useState<AppointmentAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = hasStarted(item);

  async function run(action: AppointmentAction) {
    setWorking(action);
    setError(null);
    try {
      await onAct(item, action);
    } catch (err) {
      setError(errorMessage(err));
      setWorking(null);
    }
  }

  return (
    <div className="dash-card-actions">
      {started ? (
        <p className="dash-card-note">This time has passed.</p>
      ) : (
        <button
          type="button"
          className="dash-button"
          onClick={() => void run("accept")}
          disabled={working !== null}
          aria-label={`Accept ${item.service.title} for ${item.client.full_name}`}
        >
          {working === "accept" ? "Accepting…" : "Accept"}
        </button>
      )}
      <button
        type="button"
        className="dash-button dash-button--outline"
        onClick={() => void run("decline")}
        disabled={working !== null}
        aria-label={`Decline ${item.service.title} for ${item.client.full_name}`}
      >
        {working === "decline" ? "Declining…" : "Decline"}
      </button>
      {error && (
        <p className="dash-error dash-card-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// Cancel (before the start, with a confirm dialog) and Mark complete
// (after the end).
function UpcomingActions({ item, onAct }: ActProps) {
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const started = hasStarted(item);
  const ended = hasEnded(item);

  async function complete() {
    setWorking(true);
    setError(null);
    try {
      await onAct(item, "complete");
    } catch (err) {
      setError(errorMessage(err));
      setWorking(false);
    }
  }

  return (
    <div className="dash-card-actions">
      {!started && (
        <button
          ref={cancelButton}
          type="button"
          className="dash-button dash-button--outline"
          onClick={() => setConfirming(true)}
          aria-label={`Cancel ${item.service.title} for ${item.client.full_name}`}
        >
          Cancel
        </button>
      )}
      {ended && (
        <button
          type="button"
          className="dash-button"
          onClick={() => void complete()}
          disabled={working}
          aria-label={`Mark ${item.service.title} for ${item.client.full_name} complete`}
        >
          {working ? "Saving…" : "Mark complete"}
        </button>
      )}
      {started && !ended && <p className="dash-card-note">In progress</p>}
      {error && (
        <p className="dash-error dash-card-error" role="alert">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title="Cancel this appointment?"
          confirmLabel="Cancel appointment"
          cancelLabel="Keep it"
          onConfirm={() => onAct(item, "cancel")}
          onClose={() => {
            setConfirming(false);
            cancelButton.current?.focus();
          }}
        >
          <p>
            <strong>{item.service.title}</strong> with {item.client.full_name}
          </p>
          <p>{formatTimeRange(item.start_at, item.end_at)}</p>
          <p>The time opens up for other students to book.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function ProfileTab({
  profile,
  onProfileChange,
}: {
  profile: MyProviderProfile;
  onProfileChange: (profile: MyProviderProfile) => void;
}) {
  const api = useApi();
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // PATCH answers don't include the rating fields; keep the ones we have.
  function merge(updated: MyProviderProfile) {
    onProfileChange({
      ...profile,
      ...updated,
      rating_avg: profile.rating_avg,
      review_count: profile.review_count,
    });
  }

  async function toggleBookings() {
    setToggling(true);
    setToggleError(null);
    setNotice(null);
    try {
      merge(
        await updateMyProvider(api, {
          is_accepting_bookings: !profile.is_accepting_bookings,
        }),
      );
    } catch (err) {
      setToggleError(errorMessage(err));
    } finally {
      setToggling(false);
    }
  }

  return (
    <>
      <h2 className="dash-panel-title">Profile</h2>

      <div className="dash-switch-row">
        <div>
          <p className="dash-switch-label" id="dash-accepting-label">
            Accepting bookings
          </p>
          <p className="dash-switch-help" id="dash-accepting-help">
            {profile.is_accepting_bookings
              ? "Students can request times with you."
              : "Paused. Your profile shows, but nobody can book you."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          className="dash-switch"
          aria-checked={profile.is_accepting_bookings}
          aria-labelledby="dash-accepting-label"
          aria-describedby="dash-accepting-help"
          onClick={() => void toggleBookings()}
          disabled={toggling}
        >
          <span className="dash-switch-track" aria-hidden="true">
            <span className="dash-switch-thumb" />
          </span>
          <span className="dash-switch-text" aria-hidden="true">
            {profile.is_accepting_bookings ? "On" : "Off"}
          </span>
        </button>
      </div>
      {toggleError && (
        <p className="dash-error" role="alert">
          {toggleError}
        </p>
      )}

      <ProfilePhoto profile={profile} onProfileChange={merge} />

      <p className="dash-notice" role="status">
        {notice}
      </p>
      <ProviderProfileForm
        submitLabel="Save profile"
        initial={{
          business_name: profile.business_name ?? "",
          bio: profile.bio ?? "",
          instagram_handle: profile.instagram_handle ?? "",
          campus_area: profile.campus_area,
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
