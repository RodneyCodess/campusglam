// Shared helpers for appointment lists (My bookings and the provider
// dashboard).
import { APPOINTMENTS_MAX_LIMIT } from "../api/appointments";
import type {
  AppointmentListParams,
  AppointmentListResponse,
  AppointmentStatus,
  LocationType,
} from "../types/provider";

// Status labels, as the client and as the provider sees them.
export const CLIENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  requested: "Waiting for the provider",
  confirmed: "Confirmed",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const PROVIDER_STATUS_LABELS: Record<AppointmentStatus, string> = {
  requested: "New request",
  confirmed: "Confirmed",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
  no_show: "No-show",
};

// Where the appointment happens, from each side's point of view.
export const CLIENT_LOCATION_LABELS: Record<LocationType, string> = {
  provider_place: "At the provider's place",
  client_place: "At my place",
  campus_spot: "Campus spot",
};

export const PROVIDER_LOCATION_LABELS: Record<LocationType, string> = {
  provider_place: "At your place",
  client_place: "At the client's place",
  campus_spot: "Campus spot",
};

// Statuses that are over: they no longer hold a time slot.
export const PAST_STATUSES: readonly AppointmentStatus[] = [
  "completed",
  "declined",
  "cancelled",
  "no_show",
];

export function isPastStatus(status: AppointmentStatus): boolean {
  return PAST_STATUSES.includes(status);
}

export function hasStarted(item: { start_at: string }, now = Date.now()) {
  return new Date(item.start_at).getTime() <= now;
}

export function hasEnded(item: { end_at: string }, now = Date.now()) {
  return new Date(item.end_at).getTime() <= now;
}

// A confirmed booking that's over but nobody marked complete: the student
// is asked "Was this appointment completed?".
export function needsConfirmation(
  item: { status: AppointmentStatus; end_at: string },
  now = Date.now(),
) {
  return item.status === "confirmed" && hasEnded(item, now);
}

// Fired after the student confirms or reports a booking, so the count in
// the top navigation refreshes (hooks/useNeedsConfirmationCount.ts).
export const BOOKINGS_CHANGED_EVENT = "campusglam:bookings-changed";

type ListFn<T> = (
  params: AppointmentListParams,
) => Promise<AppointmentListResponse<T>>;

// Every appointment with one status, soonest first (all pages).
export async function loadAllWithStatus<T extends { start_at: string }>(
  list: ListFn<T>,
  status: AppointmentStatus,
): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; ; offset += APPOINTMENTS_MAX_LIMIT) {
    const page = await list({ status, limit: APPOINTMENTS_MAX_LIMIT, offset });
    all.push(...page.appointments);
    if (page.appointments.length < APPOINTMENTS_MAX_LIMIT || offset > 1000) {
      break;
    }
  }
  return sortByStart(all);
}

export function sortByStart<T extends { start_at: string }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
  );
}

// One page of finished appointments (completed, declined, cancelled),
// newest start first. The server can only filter by one status, so this
// reads a page of everything and keeps the finished ones. `nextOffset` is
// where the next page starts; `hasMore` is false on the last page.
export async function loadPastPage<T extends { status: AppointmentStatus }>(
  list: ListFn<T>,
  offset: number,
): Promise<{ items: T[]; nextOffset: number; hasMore: boolean }> {
  const page = await list({ limit: APPOINTMENTS_MAX_LIMIT, offset });
  return {
    items: page.appointments.filter((item) => isPastStatus(item.status)),
    nextOffset: offset + page.appointments.length,
    hasMore: page.appointments.length === APPOINTMENTS_MAX_LIMIT,
  };
}
