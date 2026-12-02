import type { Knex } from "knex";

// How a provider gets paid, as checkboxes instead of free text:
// provider_profiles.payment_methods is a JSON array of {type, handle},
// type one of cash, card, cash_app, venmo, paypal, zelle (rules in
// src/shared/payment.ts). The types are public; the handles only reach
// clients on their confirmed bookings.
//
// The old free-text payment_info column stays (nothing is copied or
// dropped), but the app no longer reads or writes it.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.jsonb("payment_methods").notNullable().defaultTo("[]");
  });
  await knex.raw(
    `ALTER TABLE provider_profiles ADD CONSTRAINT provider_profiles_payment_methods_check
       CHECK (jsonb_typeof(payment_methods) = 'array')`,
  );
}

export async function down(knex: Knex): Promise<void> {
  // Dropping the column also drops its CHECK constraint.
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.dropColumn("payment_methods");
  });
}
