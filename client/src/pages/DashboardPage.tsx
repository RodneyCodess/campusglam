import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { errorMessage } from "../api/client";
import {
  changeAppointment,
  listIncomingAppointments,
  type AppointmentAction,
} from "../api/appointments";
import { getMyAvailability } from "../api/availability";
import { getMyProvider, updateMyProvider } from "../api/providers";
import { listMyServices } from "../api/services";
import HoursEditor from "../components/HoursEditor";
import LoadingScreen from "../components/LoadingScreen";
import ServicesManager from "../components/ServicesManager";
import AppointmentCard, {
  type OnAct,
} from "../components/dashboard/AppointmentCard";
import {
  BusinessMenu,
  ProfileSection,
  StatusSection,
} from "../components/dashboard/BusinessScreens";
import { MenuRow, MenuRows, Screen } from "../components/dashboard/Screen";
import {
  SECTION_TITLES,
  VIEW_TITLES,
  isAcceptingBookings,
  locationSearch,
  missingSetup,
  openedFrom,
  parentLocation,
  readLocation,
  wasOpenedFrom,
  type DashLocation,
  type SectionId,
  type ViewId,
} from "../components/dashboard/sections";
import { useApi } from "../hooks/useApi";
import { useCurrentUser } from "../hooks/useCurrentUser";
import {
  loadAllWithStatus,
  loadPastPage,
  sortByStart,
} from "../lib/appointments";
import { providerUrl } from "../lib/routes";
import "../styles/dashboard.css";
import type {
  AppointmentListParams,
  AvailabilityBlock,
  IncomingAppointment,
  MyProviderProfile,
  MyService,
} from "../types/provider";

const MENU: DashLocation = { view: null, section: null };

function byStartDesc(a: { start_at: string }, b: { start_at: string }) {
  return new Date(b.start_at).getTime() - new Date(a.start_at).getTime();
}

// /dashboard (providers only). A menu (Booking requests, Schedule,
// Business) and one screen per item; Business has its own screens for
// Services, Weekly hours, Profile and Business status. The open screen
// lives in the URL (see components/dashboard/sections.ts).
export default function DashboardPage() {
  const api = useApi();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { view, section } = readLocation(searchParams);
  const hasLegacyTab = searchParams.has("tab");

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
  const loadingMoreRef = useRef(false);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownRef = useRef<DashLocation | null>(null);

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

  // An old ?tab= link: swap it for the new ?view= form in place.
  useEffect(() => {
    if (!hasLegacyTab) return;
    navigate(
      { search: locationSearch({ view, section }) },
      { replace: true, state: location.state },
    );
  }, [hasLegacyTab, view, section, navigate, location.state]);

  // Focus follows navigation: a screen that opens focuses its title; going
  // back up focuses the row that opened the screen we left.
  useEffect(() => {
    if (status !== "ready") return;
    const previous = shownRef.current;
    shownRef.current = { view, section };
    if (!previous) return; // first paint: leave focus where it is
    if (previous.view === view && previous.section === section) return;

    let rowId: string | null = null;
    if (view === null && previous.view) rowId = `dash-row-${previous.view}`;
    else if (view === "business" && !section && previous.section) {
      rowId = `dash-row-business-${previous.section}`;
    }
    const row = rowId ? document.getElementById(rowId) : null;
    if (row) {
      row.focus();
    } else {
      window.scrollTo(0, 0);
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [view, section, status]);

  // The in-app Back button: one screen up. When this entry was opened
  // from that screen, step back in history instead of adding an entry.
  function goBack() {
    const parent = parentLocation({ view, section });
    if (wasOpenedFrom(location.state, parent)) {
      navigate(-1);
    } else {
      navigate({ search: locationSearch(parent) }, { replace: true });
    }
  }

  async function loadMorePast() {
    if (loadingMoreRef.current) return;
    loadingMoreRef.current = true;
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
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  // Runs a status change and moves the appointment to its new list. The
  // menu badge counts the same `requests` list, so it updates too.
  const act: OnAct = async (item, action: AppointmentAction) => {
    const updated = await changeAppointment(api, item.id, action);
    const moved = { ...item, status: updated.status };
    setRequests((prev) => prev.filter((other) => other.id !== item.id));
    setUpcoming((prev) => prev.filter((other) => other.id !== item.id));
    if (moved.status === "confirmed") {
      setUpcoming((prev) => sortByStart([...prev, moved]));
    } else {
      setPast((prev) => [moved, ...prev].sort(byStartDesc));
    }
  };

  function reload() {
    setStatus("loading");
    setAttempt((count) => count + 1);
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
          <button type="button" className="dash-button" onClick={reload}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const businessName = profile.business_name?.trim() || "Your business";

  // Shut down: reopening happens on the Account page. (RequireProvider
  // already sends closed businesses there; this catches a shutdown from
  // another tab, where the user row in memory is older than the profile.)
  if (profile.closed_at) {
    return <ClosedRedirect />;
  }

  if (view === null) {
    const fromMenu = openedFrom(MENU);
    const row = (id: ViewId) => ({
      id: `dash-row-${id}`,
      search: locationSearch({ view: id, section: null }),
      state: fromMenu,
      label: VIEW_TITLES[id],
    });
    return (
      <div className="dash">
        <header className="dash-header">
          <h1 ref={titleRef} className="dash-title" tabIndex={-1}>
            {businessName}
          </h1>
          <Link to={providerUrl(profile.id)} className="dash-link">
            View public profile
          </Link>
        </header>

        <SetupLine missing={missingSetup(profile, services, blocks)} />
        <PausedNotice profile={profile} onProfileChange={setProfile} />

        <MenuRows label="Dashboard">
          <MenuRow
            {...row("requests")}
            badge={{ count: requests.length, label: "pending" }}
          />
          <MenuRow {...row("schedule")} />
          <MenuRow {...row("business")} />
        </MenuRows>
      </div>
    );
  }

  const title = section ? SECTION_TITLES[section] : VIEW_TITLES[view];

  return (
    <div className="dash">
      <Screen title={title} titleRef={titleRef} onBack={goBack}>
        {view === "requests" && (
          <AppointmentList
            items={requests}
            kind="request"
            onAct={act}
            empty="No requests yet."
          />
        )}

        {view === "schedule" && (
          <>
            <section
              className="dash-group"
              aria-labelledby="dash-upcoming-title"
            >
              <h2 id="dash-upcoming-title" className="dash-group-title">
                Upcoming
              </h2>
              <AppointmentList
                items={upcoming}
                kind="schedule"
                onAct={act}
                empty="Nothing scheduled."
              />
            </section>

            {(past.length > 0 || pastHasMore) && (
              <section className="dash-group" aria-labelledby="dash-past-title">
                <h2 id="dash-past-title" className="dash-group-title">
                  Past
                </h2>
                <AppointmentList
                  items={past}
                  kind="schedule"
                  onAct={act}
                  empty=""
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
              </section>
            )}
          </>
        )}

        {view === "business" && !section && (
          <BusinessMenu profile={profile} services={services} blocks={blocks} />
        )}

        {section === "services" && (
          <ServicesManager services={services} onChange={setServices} />
        )}

        {section === "hours" && (
          <HoursEditor initialBlocks={blocks} onSaved={setBlocks} showPreset />
        )}

        {section === "profile" && (
          <ProfileSection profile={profile} onProfileChange={setProfile} />
        )}

        {section === "status" && (
          <StatusSection profile={profile} onProfileChange={setProfile} />
        )}
      </Screen>
    </div>
  );
}

// "Finish setup: add your services": one small line with a link per
// missing step. Hidden once everything exists.
function SetupLine({
  missing,
}: {
  missing: { section: SectionId; text: string }[];
}) {
  if (missing.length === 0) return null;
  return (
    <p className="dash-setup">
      Finish setup:{" "}
      {missing.map((item, index) => (
        <span key={item.section}>
          {index > 0 && ", "}
          <Link
            className="dash-setup-link"
            to={{
              search: locationSearch({
                view: "business",
                section: item.section,
              }),
            }}
          >
            {item.text}
          </Link>
        </span>
      ))}
    </p>
  );
}

// "Your business is paused. Unpause": turns bookings back on right here
// (clears both pause flags, like the Accepting bookings switch).
function PausedNotice({
  profile,
  onProfileChange,
}: {
  profile: MyProviderProfile;
  onProfileChange: (profile: MyProviderProfile) => void;
}) {
  const api = useApi();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

  async function unpause() {
    if (runningRef.current) return;
    runningRef.current = true;
    setWorking(true);
    setError(null);
    try {
      const updated = await updateMyProvider(api, {
        is_paused: false,
        is_accepting_bookings: true,
      });
      // PATCH answers don't include the rating fields; keep ours.
      onProfileChange({
        ...profile,
        ...updated,
        rating_avg: profile.rating_avg,
        review_count: profile.review_count,
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      runningRef.current = false;
      setWorking(false);
    }
  }

  if (isAcceptingBookings(profile) && !error) return null;

  return (
    <div className="dash-notices">
      {!isAcceptingBookings(profile) && (
        <p className="dash-paused">
          Your business is paused.{" "}
          <button
            type="button"
            className="dash-inline-button"
            onClick={() => void unpause()}
            disabled={working}
          >
            {working ? "Unpausing…" : "Unpause"}
          </button>
        </p>
      )}
      {error && (
        <p className="dash-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function AppointmentList({
  items,
  kind,
  onAct,
  empty,
}: {
  items: IncomingAppointment[];
  kind: "request" | "schedule";
  onAct: OnAct;
  empty: string;
}) {
  if (items.length === 0) {
    return empty ? <p className="dash-empty">{empty}</p> : null;
  }
  return (
    <ul className="dash-list">
      {items.map((item) => (
        <AppointmentCard key={item.id} item={item} kind={kind} onAct={onAct} />
      ))}
    </ul>
  );
}

// Refreshes the user row (so the nav drops the Dashboard link) and goes
// to the Account page, which has the reopen box.
function ClosedRedirect() {
  const { refresh } = useCurrentUser();
  const navigate = useNavigate();
  useEffect(() => {
    void refresh().finally(() => navigate("/account", { replace: true }));
  }, [refresh, navigate]);
  return null;
}
