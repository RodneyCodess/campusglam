import type { Contact, ContactType } from "../lib/contact";
import type { PaymentMethod, PaymentType } from "../lib/paymentRules";

// Must match CAMPUS_AREAS in server/src/validation/providers.ts.
export const CAMPUS_AREAS = [
  "north_campus",
  "south_campus",
  "both_campuses",
] as const;

export type CampusArea = (typeof CAMPUS_AREAS)[number];

// How an area is shown on cards and the provider page.
export const CAMPUS_AREA_LABELS: Record<CampusArea, string> = {
  north_campus: "North Campus",
  south_campus: "South Campus",
  both_campuses: "North and South Campus",
};

// The provider's own choice (the pills in the profile form).
export const CAMPUS_AREA_CHOICES: Record<CampusArea, string> = {
  north_campus: "North Campus",
  south_campus: "South Campus",
  both_campuses: "Both (I travel)",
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
  // Either one: show the profile, but no Book buttons. The feed never
  // lists paused or closed providers.
  is_paused: boolean;
  is_closed: boolean;
  // Which kinds of contact they listed, never the values (e.g.
  // ["instagram"]). Their UB email is always shared too.
  contact_types: ContactType[];
  // Which payment methods they accept, never the handles, e.g.
  // ["cash", "venmo"]. Show with describePaymentTypes.
  payment_types: PaymentType[];
  // Only when they made it public; null otherwise.
  work_address: string | null;
  created_at: string;
  rating_avg: number | null; // null when there are no reviews
  review_count: number;
  categories: string[]; // distinct categories of their active services
  min_price: string; // lowest matching price, e.g. "25.00"
  service_count: number; // number of matching services
  // Up to 6 photo URLs from their active services, each service's cover
  // first. [] when they have none.
  service_photos: string[];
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
// payment_methods (with handles) is private: public responses only have
// payment_types.
export interface MyProviderProfile extends Omit<
  ProviderProfile,
  "full_name" | "services" | "is_closed" | "contact_types" | "payment_types"
> {
  user_id: number;
  // How clients pay, with handles. Private: clients get the handles on
  // confirmed bookings; the public profile only shows the types.
  payment_methods: PaymentMethod[];
  is_paused: boolean; // hidden from the feed, no new bookings
  closed_at: string | null; // set when the business was shut down
  // Private: clients get these (plus the UB email) after you accept.
  contact_methods: Contact[];
  // Always the real value here, public or not.
  work_address: string | null;
  is_address_public: boolean;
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
  // Optional: how the provider can reach you (up to 3, same rules as a
  // provider's contact_methods). They always get your UB email.
  client_contact_methods?: Contact[];
  // Also save the same list as your account's contacts.
  save_contact?: boolean;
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
  cancel_reason: string | null;
  // The contacts you gave when booking (a copy), [] for none.
  client_contact_methods: Contact[];
  // Who marked it completed.
  completed_by?: "client" | "provider" | null;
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
  payment_methods?: PaymentMethod[]; // checked with lib/paymentRules.ts
  is_paused?: boolean; // PATCH only
  // Up to 3. Checked with the shared rules in lib/contact.ts.
  contact_methods?: Contact[];
  work_address?: string | null; // up to 200 characters
  is_address_public?: boolean;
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
  // Why the system cancelled it ("Provider closed their business",
  // "Account deleted"); null otherwise.
  cancel_reason: string | null;
  created_at: string;
  service: { id: number; title: string; category: string };
}

// One of your bookings as a client.
// A deleted account comes back as full_name "Deleted user", is_deleted true.
export interface MyAppointment extends AppointmentListBase {
  provider: {
    id: number;
    full_name: string;
    business_name: string | null;
    is_deleted: boolean;
  };
  // How to pay the provider, with handles. null unless status is
  // confirmed; [] when they listed none.
  provider_payment_methods: PaymentMethod[] | null;
  // How to reach the provider. null unless status is confirmed.
  provider_contact: ProviderContact | null;
}

export interface ProviderContact {
  email: string;
  contacts: Contact[];
  work_address: string | null; // even when it isn't public
}

// One of your appointments as a provider.
export interface IncomingAppointment extends AppointmentListBase {
  client: {
    full_name: string; // "Deleted user" for a deleted account
    is_deleted: boolean;
    email: string | null; // their UB email; null if deleted
    contacts: Contact[]; // what they gave when booking; [] for none
    // Only on open requests and upcoming bookings; null otherwise.
    photo_url: string | null;
  };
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
