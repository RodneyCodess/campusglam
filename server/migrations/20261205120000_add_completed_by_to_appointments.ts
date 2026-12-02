import type { Knex } from "knex";

// appointments.completed_by: who marked the appointment completed.
//   "provider": "Mark complete" in the dashboard (after it starts).
//   "client":   the student confirmed it in My bookings (after it ends),
//               when the provider didn't.
// NULL for every other status, and for appointments completed before this
// column existed.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("appointments", (table) => {
    table.text("completed_by");
  });
  await knex.raw(
    `ALTER TABLE appointments ADD CONSTRAINT appointments_completed_by_check
       CHECK (completed_by IS NULL OR completed_by IN ('client', 'provider'))`,
  );
}

export async function down(knex: Knex): Promise<void> {
  // Dropping the column also drops its CHECK constraint.
  await knex.schema.alterTable("appointments", (table) => {
    table.dropColumn("completed_by");
  });
}
