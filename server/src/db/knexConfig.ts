import { readFileSync } from "node:fs";
import type { Knex } from "knex";
import "dotenv/config";

// Lives in src/ so `npm run build` compiles it into dist/ with the app.
// knexfile.ts (used by the knex CLI for migrations) re-exports it, so the
// app and `npm run migrate` always connect the same way, SSL included.

// DATABASE_SSL=true turns on SSL (needed for AWS RDS). Leave it unset for
// local Docker Postgres, which doesn't use SSL.
//
// With SSL on, the server's certificate is always verified, so nobody can
// pretend to be the database. RDS certificates are signed by Amazon's own
// certificate authority, which Node doesn't know about, so point
// DATABASE_SSL_CA_FILE at Amazon's RDS bundle (see CONTRIBUTING.md).
function sslOptions() {
  if (process.env.DATABASE_SSL !== "true") {
    return undefined;
  }

  // ?sslmode=... in DATABASE_URL would replace these settings (pg reads
  // the URL last), so the CA file would be silently ignored.
  if (/[?&]sslmode=/i.test(process.env.DATABASE_URL ?? "")) {
    throw new Error(
      "Remove ?sslmode=... from DATABASE_URL. With DATABASE_SSL=true, SSL is configured by DATABASE_SSL and DATABASE_SSL_CA_FILE instead.",
    );
  }

  const caFile = process.env.DATABASE_SSL_CA_FILE;
  if (!caFile) {
    // Verified against Node's built-in list of certificate authorities.
    return { rejectUnauthorized: true };
  }
  try {
    return { rejectUnauthorized: true, ca: readFileSync(caFile, "utf8") };
  } catch {
    throw new Error(
      `Can't read DATABASE_SSL_CA_FILE (${caFile}). Check the path; relative paths start from where the server is started (usually server/).`,
    );
  }
}

const config: Knex.Config = {
  client: "pg",
  connection: {
    connectionString: process.env.DATABASE_URL,
    ssl: sslOptions(),
  },
  migrations: {
    // Relative to where the knex CLI runs: the server/ folder, next to
    // knexfile.ts. The app itself never runs migrations.
    directory: "./migrations",
  },
};

export default config;
