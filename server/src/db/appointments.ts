import type { Knex } from "knex";
import {
  TRANSITIONS,
  type AppointmentStatus,
  type TransitionAction,
} from "../lib/appointmentStatus";
import { DELETED_USER_NAME } from "../lib/names";
import {
  expiredClosedSql,
  providerGoneSql,
  providerNameSql,
} from "../lib/retention";
import { photoUrl } from "../lib/storage";
import { type Contact, storedContacts } from "../shared/contact";
import { type PaymentMethod, storedPaymentMethods } from "../shared/payment";
import type { ListAppointmentsQuery } from "../validation/appointments";
import { db } from "./knex";

// Why the system (not a person pressing Cancel) cancelled a booking.
export const CANCEL_REASONS = {
  providerClosed: "Provider closed their business",
  accountDeleted: "Account deleted",
  notCompleted: "Student reported the appointment did not take place",
} as const;

// Extra columns each status change writes, besides status.
// completed_by: who marked it completed ("client" or "provider").
const TRANSITION_FIELDS: Partial<
  Record<TransitionAction, Record<string, string>>
> = {
  complete: { completed_by: "provider" },
  confirm_completion: { completed_by: "client" },
  report_not_completed: { cancel_reason: CANCEL_REASONS.notCompleted },
};

export interface Appointment {
  id: number;
  client_id: number;
  provider_id: number;
  service_id: number;
  start_at: Date;
  end_at: Date;
  status: AppointmentStatus;
  price: string;
  location_type: string;
  location_details: string | null;
  client_notes: string | null;
  is_paid: boolean;
  // Set only when the system cancelled it (see CANCEL_REASONS).
  cancel_reason: string | null;
  // Who marked it completed: "client" or "provider"; null otherwise.
  completed_by: "client" | "provider" | null;
  // Old single-contact copy: kept in the table, no longer read or written.
  client_contact_type?: string | null;
  client_contact_value?: string | null;
  client_contact_label?: string | null;
  // A copy of the contacts the client gave when booking ([] for none).
  // Later account edits don't change it.
  client_contact_methods: Contact[];
  created_at: Date;
}

export type NewAppointment = Pick<
  Appointment,
  | "client_id"
  | "provider_id"
  | "service_id"
  | "start_at"
  | "end_at"
  | "price"
  | "location_type"
  | "location_details"
  | "client_notes"
  | "client_contact_methods"
>;

// What a booking list shows. `provider` appears in the client's list
// (/mine), `client` in the provider's list (/incoming). No emails.
export interface AppointmentListItem {
  id: number;
  status: AppointmentStatus;
  start_at: Date;
  end_at: Date;
  price: string;
  location_type: string;
  location_details: string | null;
  client_notes: string | null;
  cancel_reason: string | null;
  created_at: Date;
  service: { id: number; title: string; category: string };
  // A deleted account shows as DELETED_USER_NAME, with is_deleted true.
  provider?: {
    id: number;
    full_name: string;
    business_name: string | null;
    is_deleted: boolean;
  };
  // Client's list only. How to pay the provider, with handles. null
  // unless the status is confirmed (the same rule as contacts).
  provider_payment_methods?: PaymentMethod[] | null;
  // Client's list only. null unless the status is confirmed.
  provider_contact?: ProviderContact | null;
  // Provider's list only.
  client?: {
    full_name: string;
    is_deleted: boolean;
    // The client's UB email, from the moment they request. null if deleted.
    email: string | null;
    // What they gave when booking ([] for none). [] if deleted.
    contacts: Contact[];
    // Only while the booking is requested, or confirmed and not over yet.
    photo_url: string | null;
  };
}

// How a client reaches their provider on a confirmed booking.
export interface ProviderContact {
  email: string;
  contacts: Contact[];
  // Their work address, even when it isn't public. Only on provider_place
  // bookings; null otherwise.
  work_address: string | null;
}

// The service someone wants to book, with what we need to check it.
// Only active services from providers who aren't rejected.
export function findBookableService(serviceId: number): Promise<
  | {
      id: number;
      provider_id: number;
      duration_min: number;
      price: string;
      provider_user_id: number;
      is_accepting_bookings: boolean;
      is_paused: boolean;
      closed_at: Date | null;
    }
  | undefined
> {
  return (
    db("services")
      .join("provider_profiles", "provider_profiles.id", "services.provider_id")
      .where("services.id", serviceId)
      .where("services.is_active", true)
      .whereNot("provider_profiles.verification_status", "rejected")
      // Past its reopen window: as good as deleted, so "not found".
      .whereRaw(`NOT ${expiredClosedSql("provider_profiles")}`)
      .first(
        "services.id",
        "services.provider_id",
        "services.duration_min",
        "services.price",
        "provider_profiles.user_id as provider_user_id",
        "provider_profiles.is_accepting_bookings",
        "provider_profiles.is_paused",
        "provider_profiles.closed_at",
      )
  );
}

// Inserts the booking, or returns null if the provider is paused or closed
// or either account is deleted. FOR SHARE holds both rows until the insert
// commits, so a shutdown or account deletion running at the same time
// (both lock these rows FOR UPDATE) waits for it and then cancels it, or
// runs first and this sees the new state. Without it, a booking could
// slip in between the controller's checks and the insert.
// saveContact: also store the booking's contact as the client's account
// contact, in the same transaction.
export function insertAppointment(
  fields: NewAppointment,
  { saveContact = false }: { saveContact?: boolean } = {},
): Promise<Appointment | null> {
  return db.transaction(async (trx) => {
    // Lock order matches deleteAccountData (users, then provider_profiles),
    // so the two can't deadlock.
    const owner = await trx("provider_profiles")
      .where({ id: fields.provider_id })
      .first("user_id");
    if (!owner) return null;
    const people = await trx("users")
      .whereIn("id", [owner.user_id, fields.client_id])
      .orderBy("id")
      .forShare()
      .select("id", "deleted_at");
    const provider = await trx("provider_profiles")
      .where({ id: fields.provider_id })
      .forShare()
      .first("is_paused", "closed_at");
    if (
      !provider ||
      provider.is_paused ||
      provider.closed_at ||
      people.length < 2 ||
      people.some((person) => person.deleted_at)
    ) {
      return null;
    }
    // jsonb: knex would send a JS array as a Postgres array, not JSON.
    const contactsJson = JSON.stringify(fields.client_contact_methods);
    const [appointment] = await trx("appointments")
      .insert({ ...fields, client_contact_methods: contactsJson })
      .returning("*");
    if (saveContact && fields.client_contact_methods.length > 0) {
      await trx("users")
        .where({ id: fields.client_id })
        .update({ contact_methods: contactsJson });
    }
    return toAppointment(appointment);
  });
}

// An appointments row as the API sends it: the contact copy as a clean
// list, and without the old single-contact columns.
export function toAppointment(row: object): Appointment {
  const out: Record<string, unknown> = { ...row };
  delete out.client_contact_type;
  delete out.client_contact_value;
  delete out.client_contact_label;
  out.client_contact_methods = storedContacts(out.client_contact_methods);
  return out as unknown as Appointment;
}

function applyListFilters(
  query: Knex.QueryBuilder,
  { status, when, limit, offset }: ListAppointmentsQuery,
) {
  if (status) {
    query.where("appointments.status", status);
  }
  if (when === "upcoming") {
    query
      .where("appointments.start_at", ">=", db.fn.now())
      .orderBy("appointments.start_at", "asc");
  } else if (when === "past") {
    query
      .where("appointments.start_at", "<", db.fn.now())
      .orderBy("appointments.start_at", "desc");
  } else {
    query.orderBy("appointments.start_at", "desc");
  }
  query.orderBy("appointments.id", "desc").limit(limit).offset(offset);
}

const LIST_COLUMNS = [
  "appointments.id",
  "appointments.status",
  "appointments.start_at",
  "appointments.end_at",
  "appointments.price",
  "appointments.location_type",
  "appointments.location_details",
  "appointments.client_notes",
  "appointments.cancel_reason",
  "appointments.created_at",
  "services.id as service_id",
  "services.title as service_title",
  "services.category as service_category",
];

type ListRow = Record<string, unknown> & {
  id: number;
  status: AppointmentStatus;
  start_at: Date;
  end_at: Date;
  price: string;
  location_type: string;
  location_details: string | null;
  client_notes: string | null;
  cancel_reason: string | null;
  created_at: Date;
  service_id: number;
  service_title: string;
  service_category: string;
};

function baseItem(row: ListRow): AppointmentListItem {
  return {
    id: row.id,
    status: row.status,
    start_at: row.start_at,
    end_at: row.end_at,
    price: row.price,
    location_type: row.location_type,
    location_details: row.location_details,
    client_notes: row.client_notes,
    cancel_reason: row.cancel_reason,
    created_at: row.created_at,
    service: {
      id: row.service_id,
      title: row.service_title,
      category: row.service_category,
    },
  };
}

const PROVIDER_GONE = providerGoneSql("provider_users", "provider_profiles");
const PROVIDER_NAME = providerNameSql("provider_users", "provider_profiles");

// The user's bookings as a client.
export async function listClientAppointments(
  userId: number,
  filters: ListAppointmentsQuery,
): Promise<AppointmentListItem[]> {
  const query = db("appointments")
    .join("services", "services.id", "appointments.service_id")
    .join(
      "provider_profiles",
      "provider_profiles.id",
      "appointments.provider_id",
    )
    .join(
      "users as provider_users",
      "provider_users.id",
      "provider_profiles.user_id",
    )
    .where("appointments.client_id", userId)
    .select(
      ...LIST_COLUMNS,
      "provider_profiles.id as provider_id",
      // A deleted provider (account deleted, or business past its reopen
      // window) shows no name, only "Deleted user" / "Deleted provider".
      db.raw(`${PROVIDER_NAME} AS provider_full_name`),
      db.raw(
        `CASE WHEN NOT ${PROVIDER_GONE} THEN provider_profiles.business_name END AS provider_business_name`,
      ),
      db.raw(`${PROVIDER_GONE} AS provider_is_deleted`),
      // Contact and payment details only on confirmed bookings. Decided in
      // SQL, so for any other status the values never leave the database.
      // A deleted provider has none.
      db.raw(
        `(appointments.status = 'confirmed' AND NOT ${PROVIDER_GONE})
          AS provider_contact_visible`,
      ),
      db.raw(
        `CASE WHEN appointments.status = 'confirmed' AND NOT ${PROVIDER_GONE}
          THEN provider_users.email END AS provider_email`,
      ),
      db.raw(
        `CASE WHEN appointments.status = 'confirmed' AND NOT ${PROVIDER_GONE}
          THEN provider_profiles.contact_methods END AS provider_contact_methods`,
      ),
      db.raw(
        `CASE WHEN appointments.status = 'confirmed' AND NOT ${PROVIDER_GONE}
          THEN provider_profiles.payment_methods END AS provider_payment_methods`,
      ),
      // The work address only matters when the client goes to the
      // provider, so it's only sent for provider_place bookings.
      db.raw(
        `CASE WHEN appointments.status = 'confirmed' AND NOT ${PROVIDER_GONE}
            AND appointments.location_type = 'provider_place'
          THEN provider_profiles.work_address END AS provider_work_address`,
      ),
    );
  applyListFilters(query, filters);

  const rows: ListRow[] = await query;
  return rows.map((row) => ({
    ...baseItem(row),
    provider: {
      id: row.provider_id as number,
      full_name: row.provider_full_name as string,
      business_name: row.provider_business_name as string | null,
      is_deleted: row.provider_is_deleted as boolean,
    },
    provider_payment_methods: row.provider_contact_visible
      ? storedPaymentMethods(row.provider_payment_methods)
      : null,
    provider_contact: row.provider_contact_visible
      ? {
          email: row.provider_email as string,
          contacts: storedContacts(row.provider_contact_methods),
          work_address: (row.provider_work_address as string | null) ?? null,
        }
      : null,
  }));
}

// A provider's incoming appointments.
export async function listProviderAppointments(
  providerId: number,
  filters: ListAppointmentsQuery,
): Promise<AppointmentListItem[]> {
  const query = db("appointments")
    .join("services", "services.id", "appointments.service_id")
    .join("users as clients", "clients.id", "appointments.client_id")
    .where("appointments.provider_id", providerId)
    .select(
      ...LIST_COLUMNS,
      db.raw(
        "CASE WHEN clients.deleted_at IS NULL THEN clients.full_name ELSE ? END AS client_full_name",
        [DELETED_USER_NAME],
      ),
      db.raw("(clients.deleted_at IS NOT NULL) AS client_is_deleted"),
      db.raw(
        "CASE WHEN clients.deleted_at IS NULL THEN clients.email END AS client_email",
      ),
      "appointments.client_contact_methods",
      // The student's photo only on their open requests and upcoming
      // bookings, never on history.
      db.raw(
        `CASE WHEN clients.deleted_at IS NULL
            AND (appointments.status = 'requested'
              OR (appointments.status = 'confirmed' AND appointments.end_at > now()))
          THEN clients.photo_url END AS client_photo_url`,
      ),
    );
  applyListFilters(query, filters);

  const rows: ListRow[] = await query;
  return rows.map((row) => ({
    ...baseItem(row),
    client: {
      full_name: row.client_full_name as string,
      is_deleted: row.client_is_deleted as boolean,
      email: (row.client_email as string | null) ?? null,
      contacts: storedContacts(row.client_contact_methods),
      photo_url: photoUrl((row.client_photo_url as string | null) ?? null),
    },
  }));
}

// Who may act on an appointment: its client, its provider, or either one
// (cancel). Rows owned by anyone else never match.
export interface AppointmentOwner {
  clientId?: number;
  providerId?: number;
}

function whereOwnedBy(query: Knex.QueryBuilder, owner: AppointmentOwner) {
  query.where((q) => {
    if (owner.clientId !== undefined) {
      q.orWhere("client_id", owner.clientId);
    }
    if (owner.providerId !== undefined) {
      q.orWhere("provider_id", owner.providerId);
    }
  });
}

// Cancels every appointment of this owner that can still happen: all
// requested ones, and confirmed ones that haven't started. Ones already
// started or finished are history and are left alone. Used when a provider
// shuts down and when an account is deleted; run it inside their
// transaction. Returns how many were cancelled.
export function cancelOpenAppointments(
  trx: Knex.Transaction,
  owner: AppointmentOwner,
  reason: string,
): Promise<number> {
  // Without an owner, whereOwnedBy adds no condition and this would cancel
  // every appointment in the database.
  if (owner.clientId === undefined && owner.providerId === undefined) {
    throw new Error("cancelOpenAppointments needs a clientId or providerId");
  }
  const query = trx("appointments").where((open) => {
    open.where("status", "requested").orWhere((upcoming) => {
      upcoming
        .where("status", "confirmed")
        .where("start_at", ">", trx.fn.now());
    });
  });
  whereOwnedBy(query, owner);
  return query.update({ status: "cancelled", cancel_reason: reason });
}

// One status change as ONE conditional UPDATE:
//   UPDATE appointments SET status = <to>
//   WHERE id = ? AND <owner> AND status IN (<from>) AND <time rule>
// Every rule is checked by Postgres in the same statement that changes the
// row, so nothing can change in between. Returns undefined if no row
// matched (not yours, wrong status, or wrong time).
export async function transitionAppointment(
  appointmentId: number,
  owner: AppointmentOwner,
  action: TransitionAction,
): Promise<Appointment | undefined> {
  const rule = TRANSITIONS[action];
  const query = db<Appointment>("appointments")
    .where("id", appointmentId)
    .whereIn("status", [...rule.from]);
  whereOwnedBy(query, owner);
  // Timestamps compared in Postgres. end_at is start_at plus the service
  // duration, set when the booking was made.
  if (rule.time === "before_start") {
    query.where("start_at", ">", db.fn.now());
  } else if (rule.time === "after_start") {
    query.where("start_at", "<=", db.fn.now());
  } else if (rule.time === "after_end") {
    query.where("end_at", "<=", db.fn.now());
  }

  const [appointment] = await query
    .update({ status: rule.to, ...TRANSITION_FIELDS[action] })
    .returning("*");
  return appointment ? toAppointment(appointment) : undefined;
}

// The appointment if this owner may see it. Used after a refused status
// change to choose between 404 (not yours) and 409 (wrong status/time).
export async function findOwnedAppointment(
  appointmentId: number,
  owner: AppointmentOwner,
): Promise<Appointment | undefined> {
  const query = db("appointments").where("id", appointmentId);
  whereOwnedBy(query, owner);
  const row = await query.first();
  return row ? toAppointment(row) : undefined;
}
