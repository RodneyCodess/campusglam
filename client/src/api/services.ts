import type { Api } from "../hooks/useApi";
import type { MyService, ServiceInput } from "../types/provider";

// Every service of the signed-in provider, hidden ones included, newest
// first, each with its photos.
export function listMyServices(api: Api): Promise<MyService[]> {
  return api<MyService[]>("/api/services/mine");
}

// The answer has no `images`; a new service has none, so [] is filled in.
export async function createService(
  api: Api,
  input: ServiceInput,
): Promise<MyService> {
  const service = await api<Omit<MyService, "images">>("/api/services", {
    method: "POST",
    body: input,
  });
  return { ...service, images: [] };
}

// Send only the fields to change. The answer has no `images`, so callers
// keep the ones they already have.
export function updateService(
  api: Api,
  id: number,
  changes: Partial<ServiceInput> & { is_active?: boolean },
): Promise<Omit<MyService, "images">> {
  return api<Omit<MyService, "images">>(`/api/services/${id}`, {
    method: "PATCH",
    body: changes,
  });
}

// Soft delete: the server sets is_active to false (past bookings keep
// pointing at it). There is no permanent delete.
export function deleteService(
  api: Api,
  id: number,
): Promise<Omit<MyService, "images">> {
  return api<Omit<MyService, "images">>(`/api/services/${id}`, {
    method: "DELETE",
  });
}
