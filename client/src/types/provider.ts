// Must match CAMPUS_AREAS in server/src/validation/providers.ts.
export const CAMPUS_AREAS = [
  "north_campus",
  "south_campus",
  "downtown",
  "off_campus",
] as const;

export type CampusArea = (typeof CAMPUS_AREAS)[number];

export const CAMPUS_AREA_LABELS: Record<CampusArea, string> = {
  north_campus: "North Campus",
  south_campus: "South Campus",
  downtown: "Downtown",
  off_campus: "Off-campus",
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
  max_price?: number;
  area?: CampusArea;
  limit?: number;
  offset?: number;
}

export interface ListProvidersResponse {
  providers: ProviderListItem[];
  limit: number;
  offset: number;
}
