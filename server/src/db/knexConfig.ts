import type { Knex } from "knex";
import "dotenv/config";

// Lives in src/ so `npm run build` compiles it into dist/ with the app.
// knexfile.ts (used by the knex CLI for migrations) re-exports it.
const config: Knex.Config = {
  client: "pg",
  connection: process.env.DATABASE_URL,
  migrations: {
    // Relative to where the knex CLI runs: the server/ folder, next to
    // knexfile.ts. The app itself never runs migrations.
    directory: "./migrations",
  },
};

export default config;
