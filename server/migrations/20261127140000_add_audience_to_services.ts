import type { Knex } from "knex";

// Who a service is for: "mens", "womens" or "all". Used by the browse page's
// Men's / Women's haircut chips. Only meaningful for haircut services, but
// not enforced. Existing rows get the default, "all".
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("services", (table) => {
    table
      .text("audience")
      .notNullable()
      .defaultTo("all")
      .checkIn(["mens", "womens", "all"], "services_audience_check");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("services", (table) => {
    table.dropColumn("audience");
  });
}
