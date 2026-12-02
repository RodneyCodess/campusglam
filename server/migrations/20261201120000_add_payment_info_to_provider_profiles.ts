import type { Knex } from "knex";

// How a provider takes payment ("Venmo @name, Cash App $name or cash").
// There are no online payments: students pay the provider directly. Only
// the provider sees it on their own profile, and a client sees it on their
// confirmed or completed bookings. Never in public provider responses.
// Nullable: existing providers haven't filled it in.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("provider_profiles", (table) => {
    table
      .text("payment_info")
      .checkLength("<=", 200, "provider_profiles_payment_info_length_check");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.dropColumn("payment_info");
  });
}
