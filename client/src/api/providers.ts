import type { Api } from "../hooks/useApi";
import type {
  Appointment,
  CreateAppointmentInput,
  ListProvidersParams,
  ListProvidersResponse,
  MyProviderProfile,
  ProviderInput,
  ProviderProfile,
  ProviderReviewsResponse,
  SlotsResponse,
} from "../types/provider";

// The browse feed. Pass the function from useApi():
//   const api = useApi();
//   const { providers } = await listProviders(api, { q: "braids", limit: 12 });
export function listProviders(
  api: Api,
  params: ListProvidersParams = {},
): Promise<ListProvidersResponse> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    // Lists (category) go comma-separated: category=braids,nails.
    const text = Array.isArray(value) ? value.join(",") : value;
    if (text !== undefined && text !== "") {
      search.set(key, String(text));
    }
  }
  const query = search.toString();
  return api<ListProvidersResponse>(
    query ? `/api/providers?${query}` : "/api/providers",
  );
}

// One provider's public profile with their active services.
// Throws ApiError 404 if they don't exist (or were rejected).
export function getProvider(api: Api, id: number): Promise<ProviderProfile> {
  return api<ProviderProfile>(`/api/providers/${id}`);
}

// One page of a provider's reviews, newest first, plus their rating summary.
export function listProviderReviews(
  api: Api,
  id: number,
  { limit, offset }: { limit?: number; offset?: number } = {},
): Promise<ProviderReviewsResponse> {
  const search = new URLSearchParams();
  if (limit !== undefined) search.set("limit", String(limit));
  if (offset !== undefined) search.set("offset", String(offset));
  const query = search.toString();
  return api<ProviderReviewsResponse>(
    `/api/providers/${id}/reviews${query ? `?${query}` : ""}`,
  );
}

// The signed-in user's own provider profile, including the private
// payment_methods and contact_methods. Throws ApiError 404 if they don't have one.
export function getMyProvider(api: Api): Promise<MyProviderProfile> {
  return api<MyProviderProfile>("/api/providers/me");
}

// Bookable start times for one service on one New York date ("YYYY-MM-DD").
export function listSlots(
  api: Api,
  providerId: number,
  { serviceId, date }: { serviceId: number; date: string },
): Promise<SlotsResponse> {
  const search = new URLSearchParams({
    service_id: String(serviceId),
    date,
  });
  return api<SlotsResponse>(`/api/providers/${providerId}/slots?${search}`);
}

// Requests a booking. Only the fields in CreateAppointmentInput are sent.
export function createAppointment(
  api: Api,
  input: CreateAppointmentInput,
): Promise<Appointment> {
  const body: CreateAppointmentInput = {
    service_id: input.service_id,
    start_at: input.start_at,
    location_type: input.location_type,
    location_details: input.location_details,
    client_notes: input.client_notes,
    client_contact_methods: input.client_contact_methods,
    save_contact: input.save_contact,
  };
  return api<Appointment>("/api/appointments", { method: "POST", body });
}

// Creates the signed-in user's provider profile ("Become a provider").
// Throws ApiError 409 if they already have one.
export function createProvider(
  api: Api,
  input: ProviderInput & { bio: string },
): Promise<MyProviderProfile> {
  return api<MyProviderProfile>("/api/providers", {
    method: "POST",
    body: input,
  });
}

// Updates the signed-in user's own profile. Send only the fields to change.
export function updateMyProvider(
  api: Api,
  changes: ProviderInput,
): Promise<MyProviderProfile> {
  return api<MyProviderProfile>("/api/providers/me", {
    method: "PATCH",
    body: changes,
  });
}

// Shuts the business down (hidden, no new bookings, open bookings
// cancelled). Returns the updated profile.
export function closeMyBusiness(api: Api): Promise<MyProviderProfile> {
  return api<MyProviderProfile>("/api/providers/me/close", {
    method: "POST",
    body: { confirm: "SHUT DOWN" },
  });
}

// Undoes a shutdown or pause. Returns the updated profile.
export function reopenMyBusiness(api: Api): Promise<MyProviderProfile> {
  return api<MyProviderProfile>("/api/providers/me/reopen", {
    method: "POST",
  });
}
