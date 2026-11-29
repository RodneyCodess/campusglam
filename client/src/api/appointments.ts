import type { Api } from "../hooks/useApi";
import type {
  Appointment,
  AppointmentListParams,
  AppointmentListResponse,
  IncomingAppointment,
  MyAppointment,
} from "../types/provider";

// The server's page size limit for appointment lists.
export const APPOINTMENTS_MAX_LIMIT = 50;

function listQuery(params: AppointmentListParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

// Your bookings as a client.
export function listMyAppointments(
  api: Api,
  params: AppointmentListParams = {},
): Promise<AppointmentListResponse<MyAppointment>> {
  return api(`/api/appointments/mine${listQuery(params)}`);
}

// Your appointments as a provider (provider only).
export function listIncomingAppointments(
  api: Api,
  params: AppointmentListParams = {},
): Promise<AppointmentListResponse<IncomingAppointment>> {
  return api(`/api/appointments/incoming${listQuery(params)}`);
}

export type AppointmentAction = "accept" | "decline" | "complete" | "cancel";

// Changes an appointment's status. Throws ApiError 409 (with a message for
// people) when the change isn't allowed any more.
export function changeAppointment(
  api: Api,
  id: number,
  action: AppointmentAction,
): Promise<Appointment> {
  return api<Appointment>(`/api/appointments/${id}/${action}`, {
    method: "POST",
  });
}
