import { photoUrl } from "../lib/storage";
import { MAX_SERVICE_IMAGES } from "../lib/photos";
import { db } from "./knex";

// image_url holds the storage key (e.g. "services/12/abc.jpg"), not a full
// URL; photoUrl() builds the address when responding. That way moving to
// a CDN later is a settings change, not a data change.
export interface ServiceImageRow {
  id: number;
  service_id: number;
  image_url: string;
  display_order: number;
  created_at: Date;
}

// How a photo appears in API responses.
export interface PublicServiceImage {
  id: number;
  url: string | null; // null only if storage isn't configured (dev)
  display_order: number;
}

function toPublicImage(row: ServiceImageRow): PublicServiceImage {
  return {
    id: row.id,
    url: photoUrl(row.image_url),
    display_order: row.display_order,
  };
}

// Adds `images` (in display order, cover first) to each service, using ONE
// query for all of them however many services there are:
//   SELECT ... FROM service_images WHERE service_id IN (1, 2, 3, ...)
// then the rows are sorted into their services in code.
export async function withImages<T extends { id: number }>(
  services: T[],
): Promise<(T & { images: PublicServiceImage[] })[]> {
  if (services.length === 0) return [];

  const rows: ServiceImageRow[] = await db("service_images")
    .whereIn(
      "service_id",
      services.map((service) => service.id),
    )
    .orderBy([
      { column: "display_order", order: "asc" },
      { column: "id", order: "asc" },
    ]);

  const byService = new Map<number, PublicServiceImage[]>();
  for (const row of rows) {
    const list = byService.get(row.service_id) ?? [];
    list.push(toPublicImage(row));
    byService.set(row.service_id, list);
  }
  return services.map((service) => ({
    ...service,
    images: byService.get(service.id) ?? [],
  }));
}

// For the browse feed: up to MAX_SERVICE_IMAGES photo URLs per provider,
// from their ACTIVE services only, using ONE query for the whole page:
// every service's cover first (services oldest first, like the provider
// page), then every service's second photo, and so on.
//   per_service:  numbers each service's photos 1, 2, 3... (1 = cover)
//   per_provider: numbers each provider's photos in the order above
// and only numbers 1-6 come back. Providers without photos aren't in the
// map. Photos with no address (storage not configured, dev) are skipped.
export async function servicePhotosByProvider(
  providerIds: number[],
): Promise<Map<number, string[]>> {
  const byProvider = new Map<number, string[]>();
  if (providerIds.length === 0) return byProvider;

  const perService = db("service_images")
    .join("services", "services.id", "service_images.service_id")
    .where("services.is_active", true)
    .whereIn("services.provider_id", providerIds)
    .select(
      "services.provider_id",
      "service_images.image_url",
      "services.created_at AS service_created_at",
      "services.id AS service_id",
      db.raw(
        `ROW_NUMBER() OVER (
          PARTITION BY service_images.service_id
          ORDER BY service_images.display_order, service_images.id
        ) AS photo_rank`,
      ),
    )
    .as("per_service");

  const perProvider = db
    .from(perService)
    .select(
      "provider_id",
      "image_url",
      db.raw(
        `ROW_NUMBER() OVER (
          PARTITION BY provider_id
          ORDER BY photo_rank, service_created_at, service_id
        ) AS provider_rank`,
      ),
    )
    .as("per_provider");

  const rows: { provider_id: number; image_url: string }[] = await db
    .from(perProvider)
    .where("provider_rank", "<=", MAX_SERVICE_IMAGES)
    .orderBy([
      { column: "provider_id", order: "asc" },
      { column: "provider_rank", order: "asc" },
    ])
    .select("provider_id", "image_url");

  for (const row of rows) {
    const url = photoUrl(row.image_url);
    if (!url) continue;
    const list = byProvider.get(row.provider_id) ?? [];
    list.push(url);
    byProvider.set(row.provider_id, list);
  }
  return byProvider;
}

// The service's id if this provider owns it. Same answer (undefined) for
// "doesn't exist" and "someone else's", so callers send one 404 for both.
export async function findOwnedServiceId(
  serviceId: number,
  providerId: number,
): Promise<number | undefined> {
  const row = await db("services")
    .where({ id: serviceId, provider_id: providerId })
    .first("id");
  return row?.id;
}

export async function countServiceImages(serviceId: number): Promise<number> {
  const row = await db("service_images")
    .where({ service_id: serviceId })
    .first(db.raw("COUNT(*)::int AS count"));
  return row.count;
}

export type AddImageResult =
  | { status: "added"; image: PublicServiceImage }
  | { status: "not_found" } // no such service, or not this provider's
  | { status: "full" } // already MAX_SERVICE_IMAGES photos
  | { status: "duplicate" }; // this key is already saved

// Saves a confirmed photo as the service's last one. Runs in a transaction
// that first locks the service row (FOR UPDATE): a second request for the
// same service waits here until this one finishes, so two uploads at once
// can't both become photo number 7 or get the same display_order.
export function addServiceImage(
  serviceId: number,
  providerId: number,
  key: string,
): Promise<AddImageResult> {
  return db.transaction(async (trx) => {
    const service = await trx("services")
      .where({ id: serviceId, provider_id: providerId })
      .forUpdate()
      .first("id");
    if (!service) return { status: "not_found" };

    const { count, max_order, has_key } = await trx("service_images")
      .where({ service_id: serviceId })
      .first(
        db.raw("COUNT(*)::int AS count"),
        db.raw("MAX(display_order) AS max_order"),
        db.raw("COALESCE(BOOL_OR(image_url = ?), false) AS has_key", [key]),
      );
    if (has_key) return { status: "duplicate" };
    if (count >= MAX_SERVICE_IMAGES) return { status: "full" };

    const [row] = await trx<ServiceImageRow>("service_images")
      .insert({
        service_id: serviceId,
        image_url: key,
        // The next number after the current last photo; 0 for the first.
        display_order: max_order === null ? 0 : max_order + 1,
      })
      .returning("*");
    return { status: "added", image: toPublicImage(row) };
  });
}

// Deletes one photo row of this service and returns what it stored, so the
// caller can delete the file. undefined if there's no such photo.
export async function deleteServiceImage(
  serviceId: number,
  imageId: number,
): Promise<string | undefined> {
  const [row] = await db<ServiceImageRow>("service_images")
    .where({ id: imageId, service_id: serviceId })
    .delete()
    .returning("image_url");
  return row?.image_url;
}
