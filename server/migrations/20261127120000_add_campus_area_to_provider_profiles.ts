import type { Knex } from "knex";

// Where on or around campus a provider works, for the browse page's location
// filter. Nullable: existing providers haven't picked one yet.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("provider_profiles", (table) => {
    table
      .text("campus_area")
      .checkIn(
        ["north_campus", "south_campus", "downtown", "off_campus"],
        "provider_profiles_campus_area_check",
      );
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("provider_profiles", (table) => {
    table.dropColumn("campus_area");
  });
}
