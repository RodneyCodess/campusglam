import type { Knex } from "knex";

// 1) Clients can save several contacts, like providers:
//    users.contact_methods and appointments.client_contact_methods are JSON
//    arrays of {type, value, label} (rules in src/shared/contact.ts).
//    Each existing single contact (users.contact_type/value/label and
//    appointments.client_contact_type/value/label) is copied in. The old
//    columns stay but the app no longer reads or writes them.
// 2) Campus area "both_campuses" (the provider travels to North and South
//    Campus). The CHECK constraint from add_campus_area_to_provider_profiles
//    is replaced with one that also allows it.

const OLD_AREAS = ["north_campus", "south_campus", "downtown", "off_campus"];
const NEW_AREAS = [...OLD_AREAS, "both_campuses"];

function areaCheck(areas: string[]) {
  return `ALTER TABLE provider_profiles ADD CONSTRAINT provider_profiles_campus_area_check
    CHECK (campus_area IN (${areas.map((area) => `'${area}'`).join(", ")}))`;
}

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("users", (table) => {
    table.jsonb("contact_methods").notNullable().defaultTo("[]");
  });
  await knex.raw(
    `ALTER TABLE users ADD CONSTRAINT users_contact_methods_check
       CHECK (jsonb_typeof(contact_methods) = 'array')`,
  );
  await knex.raw(
    `UPDATE users
        SET contact_methods = jsonb_build_array(jsonb_build_object(
          'type', contact_type,
          'value', contact_value,
          'label', CASE WHEN contact_type = 'other' THEN contact_label END))
      WHERE contact_type IS NOT NULL AND COALESCE(contact_value, '') <> ''`,
  );

  await knex.schema.alterTable("appointments", (table) => {
    table.jsonb("client_contact_methods").notNullable().defaultTo("[]");
  });
  await knex.raw(
    `ALTER TABLE appointments ADD CONSTRAINT appointments_client_contact_methods_check
       CHECK (jsonb_typeof(client_contact_methods) = 'array')`,
  );
  await knex.raw(
    `UPDATE appointments
        SET client_contact_methods = jsonb_build_array(jsonb_build_object(
          'type', client_contact_type,
          'value', client_contact_value,
          'label', CASE WHEN client_contact_type = 'other' THEN client_contact_label END))
      WHERE client_contact_type IS NOT NULL
        AND COALESCE(client_contact_value, '') <> ''`,
  );

  await knex.raw(
    "ALTER TABLE provider_profiles DROP CONSTRAINT provider_profiles_campus_area_check",
  );
  await knex.raw(areaCheck(NEW_AREAS));
}

export async function down(knex: Knex): Promise<void> {
  // The old constraint doesn't allow "both_campuses"; those providers go
  // back to no campus area.
  await knex.raw(
    "ALTER TABLE provider_profiles DROP CONSTRAINT provider_profiles_campus_area_check",
  );
  await knex("provider_profiles")
    .where({ campus_area: "both_campuses" })
    .update({ campus_area: null });
  await knex.raw(areaCheck(OLD_AREAS));

  // The single-contact columns were kept (and still hold the first
  // contact as of the migration), so only the arrays are dropped. Contacts
  // added after the migration are lost.
  await knex.schema.alterTable("appointments", (table) => {
    table.dropColumn("client_contact_methods");
  });
  await knex.schema.alterTable("users", (table) => {
    table.dropColumn("contact_methods");
  });
}
