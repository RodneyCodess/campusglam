import type {
  CampusArea,
  CreateProviderInput,
  ListProvidersQuery,
  UpdateProviderInput,
} from "../validation/providers";
import { photoUrl } from "../lib/storage";
import { db } from "./knex";
import { providerRatingsSubquery, toRatingAvg } from "./reviews";
import { type PublicServiceImage, withImages } from "./serviceImages";
import type { User } from "./users";

export interface ProviderProfile {
  id: number;
  user_id: number;
  business_name: string | null;
  bio: string | null;
  photo_url: string | null;
  instagram_handle: string | null;
  verification_status: "pending" | "verified" | "rejected";
  is_accepting_bookings: boolean;
  campus_area: CampusArea | null;
  created_at: Date;
}

// What anyone signed in may see about a provider: no email, no
// clerk_user_id, no internal user_id.
export interface PublicProvider extends ProviderRating {
  id: number;
  full_name: string;
  business_name: string | null;
  bio: string | null;
  photo_url: string | null;
  instagram_handle: string | null;
  verification_status: "pending" | "verified";
  is_accepting_bookings: boolean;
  campus_area: CampusArea | null;
  created_at: Date;
}

// A provider on the browse page: the public fields plus a summary of the
// services that matched the filters.
export interface ProviderListing extends PublicProvider {
  categories: string[]; // distinct categories of all their active services
  min_price: string; // lowest matching price, e.g. "25.00"
  service_count: number; // number of matching services
}

// Computed from reviews on every read, never stored.
export interface ProviderRating {
  rating_avg: number | null; // 1 decimal; null when there are no reviews
  review_count: number; // 0 when there are no reviews
}

export type ProviderProfileWithRating = ProviderProfile & ProviderRating;

export interface PublicService {
  id: number;
  category: string;
  title: string;
  description: string | null;
  // Postgres decimals arrive as strings (e.g. "40.00") to avoid rounding.
  price: string;
  duration_min: number;
  audience: "mens" | "womens" | "all";
  images: PublicServiceImage[];
}

const PUBLIC_PROVIDER_COLUMNS = [
  "provider_profiles.id",
  "users.full_name",
  "provider_profiles.business_name",
  "provider_profiles.bio",
  "provider_profiles.photo_url",
  "provider_profiles.instagram_handle",
  "provider_profiles.verification_status",
  "provider_profiles.is_accepting_bookings",
  "provider_profiles.campus_area",
  "provider_profiles.created_at",
];

// LEFT JOIN keeps every provider, even ones with no row in the ratings
// subquery (no reviews). For those, ratings.* is NULL: rating_avg stays
// null and COALESCE turns review_count into 0. A plain JOIN would drop
// providers without reviews entirely.
const RATING_COLUMNS = [
  "ratings.rating_avg",
  db.raw("COALESCE(ratings.review_count, 0)::int AS review_count"),
];

function withRatings(query: ReturnType<typeof db>) {
  return query.leftJoin(
    providerRatingsSubquery(),
    "ratings.provider_id",
    "provider_profiles.id",
  );
}

// photo_url is stored as a storage key ("providers/7/abc.jpg"); responses
// carry the full address. Old full https URLs pass through unchanged.
function withPhotoUrl<T extends { photo_url: string | null }>(row: T): T {
  return { ...row, photo_url: photoUrl(row.photo_url) };
}

// rating_avg comes back as text ("4.5"); turn it into a number.
function toPublicProvider<
  T extends { rating_avg: string | number | null; photo_url: string | null },
>(row: T): T & { rating_avg: number | null } {
  return withPhotoUrl({ ...row, rating_avg: toRatingAvg(row.rating_avg) });
}

// Public endpoints show pending and verified providers, never rejected ones.
// Ratings for every row come from the same single query.
function publicProvidersQuery() {
  return withRatings(db("provider_profiles"))
    .join("users", "users.id", "provider_profiles.user_id")
    .whereNot("provider_profiles.verification_status", "rejected")
    .select([...PUBLIC_PROVIDER_COLUMNS, ...RATING_COLUMNS]);
}

export function findProviderByUserId(userId: number) {
  return db<ProviderProfile>("provider_profiles")
    .where({ user_id: userId })
    .first();
}

// Creates the profile AND marks the user as a provider. Both writes run in
// one transaction: if either fails, neither is saved, so users.is_provider
// can never disagree with whether a profile exists.
export function createProviderProfile(
  userId: number,
  fields: CreateProviderInput,
): Promise<ProviderProfile> {
  return db.transaction(async (trx) => {
    const [profile] = await trx<ProviderProfile>("provider_profiles")
      .insert({ ...fields, user_id: userId })
      .returning("*");

    await trx<User>("users")
      .where({ id: userId })
      .update({ is_provider: true });

    return withPhotoUrl(profile);
  });
}

// The signed-in user's own profile plus ratings (GET /api/providers/me).
// Works even for rejected providers, unlike the public queries.
export async function findOwnProviderWithRatings(
  userId: number,
): Promise<ProviderProfileWithRating | undefined> {
  const row = await withRatings(db("provider_profiles"))
    .where("provider_profiles.user_id", userId)
    .first(["provider_profiles.*", ...RATING_COLUMNS]);
  return row ? toPublicProvider(row) : undefined;
}

export async function updateProviderByUserId(
  userId: number,
  fields: UpdateProviderInput,
): Promise<ProviderProfile | undefined> {
  const [profile] = await db<ProviderProfile>("provider_profiles")
    .where({ user_id: userId })
    .update(fields)
    .returning("*");
  return profile ? withPhotoUrl(profile) : undefined;
}

// Sets (or, with null, clears) a provider's photo and returns the updated
// profile plus the previous stored value, so the caller can delete the old
// file once the database change is saved. FOR UPDATE makes two photo
// changes at once take turns, so each one sees the true previous photo.
export function replaceProviderPhoto(
  providerId: number,
  key: string | null,
): Promise<{ profile: ProviderProfile; previous: string | null }> {
  return db.transaction(async (trx) => {
    const current = await trx<ProviderProfile>("provider_profiles")
      .where({ id: providerId })
      .forUpdate()
      .first("photo_url");
    const [profile] = await trx<ProviderProfile>("provider_profiles")
      .where({ id: providerId })
      .update({ photo_url: key })
      .returning("*");
    return {
      profile: withPhotoUrl(profile),
      previous: current?.photo_url ?? null,
    };
  });
}

export async function findPublicProviderById(
  id: number,
): Promise<PublicProvider | undefined> {
  const row = await publicProvidersQuery()
    .where("provider_profiles.id", id)
    .first();
  return row ? toPublicProvider(row) : undefined;
}

// Active services only; hidden ones (is_active = false) stay private. Each
// comes with its photos (one extra query for all of them).
export async function findActiveServicesByProviderId(
  providerId: number,
): Promise<PublicService[]> {
  const services = await db("services")
    .where({ provider_id: providerId, is_active: true })
    .orderBy("created_at", "asc")
    .select(
      "id",
      "category",
      "title",
      "description",
      "price",
      "duration_min",
      "audience",
    );
  return withImages(services);
}

// Which services count, as one SQL condition on "services" (is_active is
// checked separately):
//   (category in `category` OR a haircut for a chosen `haircut` audience)
//   AND min_price <= price <= max_price
// The OR part only applies when category or haircut is given. A haircut
// marked "all" matches both "mens" and "womens".
function serviceFilter({
  category = [],
  haircut = [],
  min_price,
  max_price,
}: Pick<
  ListProvidersQuery,
  "category" | "haircut" | "min_price" | "max_price"
>): { sql: string; bindings: (string | number)[] } {
  const conditions: string[] = [];
  const bindings: (string | number)[] = [];
  const placeholders = (list: readonly unknown[]) =>
    list.map(() => "?").join(", ");

  const kinds: string[] = [];
  if (category.length > 0) {
    kinds.push(`services.category IN (${placeholders(category)})`);
    bindings.push(...category);
  }
  if (haircut.length > 0) {
    const audiences = [...haircut, "all"];
    kinds.push(
      `(services.category = ? AND services.audience IN (${placeholders(audiences)}))`,
    );
    bindings.push("haircut", ...audiences);
  }
  if (kinds.length > 0) {
    conditions.push(`(${kinds.join(" OR ")})`);
  }
  if (min_price !== undefined) {
    conditions.push("services.price >= ?");
    bindings.push(min_price);
  }
  if (max_price !== undefined) {
    conditions.push("services.price <= ?");
    bindings.push(max_price);
  }
  return {
    sql: conditions.length > 0 ? conditions.join(" AND ") : "TRUE",
    bindings,
  };
}

// Escapes LIKE wildcards so a search for "50%" or "a_b" matches that text
// literally. The backslash itself is escaped first.
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// The browse feed. S is a provider's active services that match the service
// filters (see serviceFilter). A provider is listed when S isn't empty and q
// (if given) is in their business name, their full name, or the title or
// category of a service in S. min_rating and new_only filter the provider,
// not services.
//
// Order is a daily shuffle: md5(id || today's date in New York). It changes
// every day without a scheduled job, and stays the same all day, so
// limit/offset pages never repeat or skip a provider.
export async function listPublicProviders({
  q,
  category,
  haircut,
  min_price,
  max_price,
  area,
  min_rating,
  new_only,
  limit,
  offset,
}: ListProvidersQuery): Promise<ProviderListing[]> {
  const filter = serviceFilter({ category, haircut, min_price, max_price });
  const inS = (query: ReturnType<typeof db>) =>
    query
      .where("services.is_active", true)
      .whereRaw(filter.sql, filter.bindings);

  // One row per provider: the summary of S, plus categories from all of
  // their active services. min_price/service_count are NULL/0 when S is
  // empty, and the HAVING drops those providers. FILTER uses the same
  // condition as inS, so the count and price always describe S.
  const sFilter = filter.sql;
  const sBindings = filter.bindings;
  const summary = db("services")
    .where("is_active", true)
    .groupBy("provider_id")
    .select(
      "provider_id",
      db.raw("array_agg(DISTINCT category ORDER BY category) AS categories"),
      db.raw(`MIN(price) FILTER (WHERE ${sFilter}) AS min_price`, sBindings),
      db.raw(
        `(COUNT(*) FILTER (WHERE ${sFilter}))::int AS service_count`,
        sBindings,
      ),
    )
    .havingRaw(`COUNT(*) FILTER (WHERE ${sFilter}) > 0`, sBindings)
    .as("summary");

  const query = publicProvidersQuery()
    .join(summary, "summary.provider_id", "provider_profiles.id")
    .select("summary.categories", "summary.min_price", "summary.service_count")
    .orderByRaw(
      `md5(provider_profiles.id::text || to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD')), provider_profiles.id`,
    )
    .limit(limit)
    .offset(offset);

  if (area) {
    query.where("provider_profiles.campus_area", area);
  }

  // Compared with the rounded average the API shows, so a card showing 4.0
  // always passes min_rating=4. No reviews means rating_avg is NULL, which
  // never passes.
  if (min_rating !== undefined) {
    query.where("ratings.rating_avg", ">=", min_rating);
  }

  // Same rule as the client's "New" badge: created less than 14 days ago.
  if (new_only) {
    query.whereRaw("provider_profiles.created_at > now() - interval '14 days'");
  }

  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    query.where((match) => {
      match
        .whereRaw("provider_profiles.business_name ILIKE ? ESCAPE '\\'", [
          pattern,
        ])
        .orWhereRaw("users.full_name ILIKE ? ESCAPE '\\'", [pattern])
        .orWhereExists(
          inS(
            db("services")
              .select(db.raw("1"))
              .whereRaw("services.provider_id = provider_profiles.id"),
          ).where((service) => {
            service
              .whereRaw("services.title ILIKE ? ESCAPE '\\'", [pattern])
              .orWhereRaw("services.category ILIKE ? ESCAPE '\\'", [pattern]);
          }),
        );
    });
  }

  const rows = await query;
  return rows.map(toPublicProvider);
}
