import type { Knex } from "knex";

// How people reach each other, and a photo for every account.
//
// The UB email is never stored here: it's users.email, shown automatically
// (see docs/api.md, "Contact info").
//
// users.contact_type / contact_value / contact_label: how providers reach
//   this person ("How providers reach you" on the Account page). One
//   contact, optional. contact_label is only for "other" (e.g. "Snapchat").
// users.photo_url: the account photo's storage key, like
//   provider_profiles.photo_url.
// provider_profiles.contact_methods: up to 3 contacts clients get after the
//   provider accepts, as a JSON array of {type, value, label}.
// provider_profiles.work_address / is_address_public: where the provider
//   works. Public: shown on their profile. Private (the default): only on
//   the client's confirmed bookings.
// appointments.client_contact_*: a copy of the contact the client gave when
//   booking. Later edits to the account don't change old bookings.
const CONTACT_TYPES = "('instagram', 'phone', 'other')";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("users", (table) => {
    table.text("contact_type");
    table.text("contact_value");
    table.text("contact_label");
    table.text("photo_url");
  });
  await knex.raw(
    `ALTER TABLE users ADD CONSTRAINT users_contact_type_check
       CHECK (contact_type IS NULL OR contact_type IN ${CONTACT_TYPES})`,
  );

  await knex.schema.alterTable("provider_profiles", (table) => {
    table.jsonb("contact_methods").notNullable().defaultTo("[]");
    table.text("work_address");
    table.boolean("is_address_public").notNullable().defaultTo(false);
  });
  await knex.raw(
    `ALTER TABLE provider_profiles ADD CONSTRAINT provider_profiles_contact_methods_check
       CHECK (jsonb_typeof(contact_methods) = 'array')`,
  );

  await knex.schema.alterTable("appointments", (table) => {
    table.text("client_contact_type");
    table.text("client_contact_value");
    table.text("client_contact_label");
  });
  await knex.raw(
    `ALTER TABLE appointments ADD CONSTRAINT appointments_client_contact_type_check
       CHECK (client_contact_type IS NULL OR client_contact_type IN ${CONTACT_TYPES})`,
  );
}

export async function down(knex: Knex): Promise<void> {
  // Dropping a column also drops its CHECK constraint.
  await knex.schema.alterTable("appointments", (table) => {
    table.dropColumn("client_contact_label");
    table.dropColumn("client_contact_value");
    table.dropColumn("client_contact_type");
  });
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.dropColumn("is_address_public");
    table.dropColumn("work_address");
    table.dropColumn("contact_methods");
  });
  await knex.schema.alterTable("users", (table) => {
    table.dropColumn("photo_url");
    table.dropColumn("contact_label");
    table.dropColumn("contact_value");
    table.dropColumn("contact_type");
  });
}
