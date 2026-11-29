// Must match CAMPUS_AREAS in server/src/validation/providers.ts.
export const CAMPUS_AREAS = ["north_campus", "south_campus"] as const;

export type CampusArea = (typeof CAMPUS_AREAS)[number];

export const CAMPUS_AREA_LABELS: Record<CampusArea, string> = {
  north_campus: "North Campus",
  south_campus: "South Campus",
};

// One provider in the GET /api/providers feed. See docs/api.md.
export interface ProviderListItem {
  id: number;
  full_name: string;
  business_name: string | null;
  bio: string | null;
  photo_url: string | null;
  instagram_handle: string | null;
  verification_status: "pending" | "verified";
  is_accepting_bookings: boolean;
  campus_area: CampusArea | null;
  created_at: string;
  rating_avg: number | null; // null when there are no reviews
  review_count: number;
  categories: string[]; // distinct categories of their active services
  min_price: string; // lowest matching price, e.g. "25.00"
  service_count: number; // number of matching services
}

export interface ListProvidersParams {
  q?: string; // 2 to 50 characters
  category?: string[]; // sent comma-separated; see docs/api.md for values
  haircut?: string[]; // "mens", "womens"; sent comma-separated
  min_price?: number; // 0 or more, at most max_price
  max_price?: number; // more than 0
  area?: CampusArea;
  min_rating?: number; // 1 to 5
  new_only?: boolean;
  limit?: number;
  offset?: number;
}

export interface ListProvidersResponse {
  providers: ProviderListItem[];
  limit: number;
  offset: number;
}

// Who a service is for. Meant for haircuts; "all" for everything else.
export type ServiceAudience = "mens" | "womens" | "all";

// One photo of a service, cover first. See docs/api.md "Service photos".
export interface ServiceImage {
  id: number;
  url: string;
  display_order: number;
}

// One active service in GET /api/providers/:id.
export interface ProviderService {
  id: number;
  category: string;
  title: string;
  description: string | null;
  price: string; // e.g. "25.00"; use Number(price)
  duration_min: number;
  audience: ServiceAudience;
  images: ServiceImage[];
}

// GET /api/providers/:id: the same public fields as the browse feed, plus
// the provider's active services ([] if none).
export interface ProviderProfile extends Omit<
  ProviderListItem,
  "categories" | "min_price" | "service_count"
> {
  services: ProviderService[];
}

// One review in GET /api/providers/:id/reviews, newest first.
export interface Review {
  id: number;
  rating: number; // 1 to 5
  comment: string | null;
  created_at: string;
  reviewer_name: string; // first name + last initial, e.g. "Maya J."
}

export interface ProviderReviewsResponse {
  rating_avg: number | null; // null when there are no reviews
  review_count: number;
  reviews: Review[];
  limit: number;
  offset: number;
}

// GET /api/providers/me: the signed-in user's own profile (no services).
export interface MyProviderProfile extends Omit<
  ProviderProfile,
  "full_name" | "services"
> {
  user_id: number;
}

// One bookable start time from GET /api/providers/:id/slots. All times are
// New York time. Show `label`; send `start_at` back when booking.
export interface Slot {
  start_time: string; // "10:00"
  label: string; // "10:00 AM"
  start_at: string; // "2026-11-16T10:00:00-05:00"
  end_at: string;
}

export interface SlotsResponse {
  date: string; // "YYYY-MM-DD", a New York calendar day
  time_zone: "America/New_York";
  service_id: number;
  duration_min: number;
  slots: Slot[]; // [] when there are no hours that day or all are taken
}

export type LocationType = "provider_place" | "client_place" | "campus_spot";

export type AppointmentStatus =
  | "requested"
  | "confirmed"
  | "declined"
  | "cancelled"
  | "completed"
  | "no_show";

// POST /api/appointments body. The server sets price, status, provider_id
// and end_at itself; sending any of them is a 400.
export interface CreateAppointmentInput {
  service_id: number;
  start_at: string; // a slot's start_at, unchanged
  location_type: LocationType;
  location_details?: string; // up to 200 characters
  client_notes?: string; // up to 500 characters
}

// An appointment as the server returns it (201 from POST /api/appointments).
export interface Appointment {
  id: number;
  client_id: number;
  provider_id: number;
  service_id: number;
  start_at: string;
  end_at: string;
  status: AppointmentStatus;
  price: string;
  location_type: LocationType;
  location_details: string | null;
  client_notes: string | null;
  is_paid: boolean;
  created_at: string;
}

// A service as its owner sees it (GET /api/services/mine), including hidden
// ones. POST/PATCH/DELETE answers have the same shape without `images`.
export interface MyService {
  id: number;
  provider_id: number;
  category: string;
  title: string;
  description: string | null;
  price: string;
  duration_min: number;
  audience: ServiceAudience;
  is_active: boolean;
  created_at: string;
  images: ServiceImage[];
}

// POST /api/services body (PATCH takes any subset, plus is_active).
export interface ServiceInput {
  category: string;
  title: string;
  description?: string | null;
  price: number;
  duration_min: number;
  audience?: ServiceAudience;
}

// POST /api/providers and PATCH /api/providers/me body.
export interface ProviderInput {
  bio?: string;
  business_name?: string | null;
  instagram_handle?: string | null;
  campus_area?: CampusArea | null;
  is_accepting_bookings?: boolean;
}

// One weekly hours block. day_of_week: 0 = Sunday ... 6 = Saturday. Times
// are New York wall-clock "HH:MM"; end_time may be "24:00".
export interface AvailabilityBlock {
  id?: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

export interface AvailabilityResponse {
  time_zone: "America/New_York";
  blocks: AvailabilityBlock[];
}

// Fields shared by GET /api/appointments/mine and /incoming.
interface AppointmentListBase {
  id: number;
  status: AppointmentStatus;
  start_at: string;
  end_at: string;
  price: string;
  location_type: LocationType;
  location_details: string | null;
  client_notes: string | null;
  created_at: string;
  service: { id: number; title: string; category: string };
}

// One of your bookings as a client.
export interface MyAppointment extends AppointmentListBase {
  provider: { id: number; full_name: string; business_name: string | null };
}

// One of your appointments as a provider. Only the client's name is shared.
export interface IncomingAppointment extends AppointmentListBase {
  client: { full_name: string };
}

export interface AppointmentListResponse<T> {
  appointments: T[];
  limit: number;
  offset: number;
}

export interface AppointmentListParams {
  status?: AppointmentStatus;
  when?: "upcoming" | "past";
  limit?: number;
  offset?: number;
}

// One review you wrote (GET /api/reviews/mine).
export interface MyReview {
  id: number;
  appointment_id: number;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface CreateReviewInput {
  appointment_id: number;
  rating: number; // 1 to 5
  comment?: string | null;
}

// Step 1 of a photo upload: a signed form for storage. See docs/api.md.
export interface PhotoUpload {
  upload: { url: string; fields: Record<string, string> };
  key: string;
  expires_at: string;
}
