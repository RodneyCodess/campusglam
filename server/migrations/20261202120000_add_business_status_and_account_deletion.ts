import type { Knex } from "knex";

// Pause / shut down a business, and delete an account.
//
// provider_profiles.is_paused: hidden from the feed and can't get new
//   bookings. Reversible from the dashboard.
// provider_profiles.closed_at: set when the provider shuts their business
//   down (which also pauses it). "Reopen" clears both.
// appointments.cancel_reason: why the system cancelled a booking, e.g.
//   "Provider closed their business" or "Account deleted". NULL for
//   ordinary cancels.
// users.deleted_at: the account was deleted. The row stays (past
//   appointments and reviews point at it) but its personal data is removed.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.boolean("is_paused").notNullable().defaultTo(false);
    table.timestamp("closed_at");
  });
  await knex.schema.alterTable("appointments", (table) => {
    table.text("cancel_reason");
  });
  await knex.schema.alterTable("users", (table) => {
    table.timestamp("deleted_at");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("users", (table) => {
    table.dropColumn("deleted_at");
  });
  await knex.schema.alterTable("appointments", (table) => {
    table.dropColumn("cancel_reason");
  });
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.dropColumn("closed_at");
    table.dropColumn("is_paused");
  });
}
