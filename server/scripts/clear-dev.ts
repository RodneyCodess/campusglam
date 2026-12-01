// Dev-only: empties every table in the local database, keeping the knex
// migration tables so the schema stays migrated.
//
//   npm run db:clear   (from server/)
//
// Refuses to run when NODE_ENV is production or when DATABASE_URL points
// anywhere but localhost / 127.0.0.1.
//
// Importing db loads server/.env (dotenv) but doesn't connect: knex only
// opens a connection on the first query, which happens after the checks.
import { db } from "../src/db/knex";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
const KEEP_TABLES = ["knex_migrations", "knex_migrations_lock"];

function refuse(message: string): never {
  console.error(`db:clear refused: ${message}`);
  console.error("Nothing was changed.");
  process.exit(1);
}

function checkSafeToRun() {
  if (process.env.NODE_ENV === "production") {
    refuse("NODE_ENV is production.");
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    refuse("DATABASE_URL isn't set (check server/.env).");
  }

  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    refuse("DATABASE_URL isn't a valid URL.");
  }
  if (!LOCAL_HOSTS.includes(hostname)) {
    refuse(
      `DATABASE_URL points to "${hostname || "(no host)"}", not localhost or 127.0.0.1. ` +
        "This command only empties a local database.",
    );
  }
}

async function clear() {
  checkSafeToRun();

  const rows: { tablename: string }[] = await db("pg_catalog.pg_tables")
    .select("tablename")
    .where("schemaname", "public")
    .whereNotIn("tablename", KEEP_TABLES)
    .orderBy("tablename");
  const tables = rows.map((row) => row.tablename);

  if (tables.length === 0) {
    console.log("No tables to clear in the public schema.");
    return;
  }

  // One statement, so either every table is emptied or none is. ?? quotes
  // each name as an identifier ("public"."users").
  await db.raw(
    `TRUNCATE TABLE ${tables.map(() => "??").join(", ")} RESTART IDENTITY CASCADE`,
    tables.map((table) => `public.${table}`),
  );

  console.log(`Cleared ${tables.length} tables (ids restart at 1):`);
  for (const table of tables) {
    console.log(`  - ${table}`);
  }
  console.log(`Kept: ${KEEP_TABLES.join(", ")}.`);
}

clear()
  .catch((err) => {
    console.error("db:clear failed; nothing was changed.");
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
