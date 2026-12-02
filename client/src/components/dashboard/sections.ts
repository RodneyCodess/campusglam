import type {
  AvailabilityBlock,
  MyProviderProfile,
  MyService,
} from "../../types/provider";

// The dashboard is a menu plus separate screens, kept in the URL:
//   /dashboard                                  the menu
//   /dashboard?view=requests | schedule | business
//   /dashboard?view=business&section=services | hours | profile | status
export const VIEW_IDS = ["requests", "schedule", "business"] as const;
export type ViewId = (typeof VIEW_IDS)[number];

export const SECTION_IDS = ["services", "hours", "profile", "status"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface DashLocation {
  view: ViewId | null; // null: the menu
  section: SectionId | null; // only with view "business"
}

function isViewId(value: string | null): value is ViewId {
  return VIEW_IDS.some((id) => id === value);
}

function isSectionId(value: string | null): value is SectionId {
  return SECTION_IDS.some((id) => id === value);
}

// Old ?tab= values (from the tabbed dashboard) and where they lead now.
const LEGACY_TABS: Record<string, DashLocation> = {
  requests: { view: "requests", section: null },
  upcoming: { view: "schedule", section: null },
  past: { view: "schedule", section: null },
  schedule: { view: "schedule", section: null },
  business: { view: "business", section: null },
  services: { view: "business", section: "services" },
  hours: { view: "business", section: "hours" },
  profile: { view: "business", section: "profile" },
  status: { view: "business", section: "status" },
  danger: { view: "business", section: "status" },
};

// Where the URL points. ?view= wins over an old ?tab=; anything unknown
// falls back to the menu (or the Business menu for an unknown section).
export function readLocation(params: URLSearchParams): DashLocation {
  const view = params.get("view");
  if (isViewId(view)) {
    const section = params.get("section");
    return {
      view,
      section: view === "business" && isSectionId(section) ? section : null,
    };
  }
  const tab = params.get("tab");
  if (tab && Object.hasOwn(LEGACY_TABS, tab)) return LEGACY_TABS[tab];
  return { view: null, section: null };
}

// The query string for a location ("" for the menu).
export function locationSearch({ view, section }: DashLocation): string {
  if (!view) return "";
  const params = new URLSearchParams({ view });
  if (view === "business" && section) params.set("section", section);
  return `?${params.toString()}`;
}

// The screen one level up: a Business section -> Business -> the menu.
export function parentLocation(location: DashLocation): DashLocation {
  if (location.section) return { view: "business", section: null };
  return { view: null, section: null };
}

// History state for entries the dashboard pushes itself: which screen it
// was opened from. The in-app Back button steps back in history when that
// is the parent screen, so browser history doesn't pile up.
export function openedFrom(from: DashLocation) {
  return { dashFrom: locationSearch(from) };
}

export function wasOpenedFrom(state: unknown, from: DashLocation): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    "dashFrom" in state &&
    state.dashFrom === locationSearch(from)
  );
}

export const VIEW_TITLES: Record<ViewId, string> = {
  requests: "Booking requests",
  schedule: "Schedule",
  business: "Business",
};

export const SECTION_TITLES: Record<SectionId, string> = {
  services: "Services",
  hours: "Weekly hours",
  profile: "Profile",
  status: "Business status",
};

// One switch, "Accepting bookings": off when paused, or when the old
// is_accepting_bookings flag was turned off.
export function isAcceptingBookings(profile: MyProviderProfile) {
  return !profile.is_paused && profile.is_accepting_bookings;
}

export function businessStatusText(profile: MyProviderProfile) {
  return isAcceptingBookings(profile) ? "Accepting bookings" : "Paused";
}

// What's still missing before students can book, in setup order. Each
// step only checks that the thing exists:
// - profile: a bio (the server requires one; business name is optional
//   there, so it isn't required here),
// - services: any service, hidden ones included,
// - hours: at least one weekly block.
export function missingSetup(
  profile: MyProviderProfile,
  services: MyService[],
  blocks: AvailabilityBlock[],
): { section: SectionId; text: string }[] {
  const missing: { section: SectionId; text: string }[] = [];
  if (!profile.bio?.trim()) {
    missing.push({ section: "profile", text: "add a bio" });
  }
  if (services.length === 0) {
    missing.push({ section: "services", text: "add your services" });
  }
  if (blocks.length === 0) {
    missing.push({ section: "hours", text: "set your weekly hours" });
  }
  return missing;
}
