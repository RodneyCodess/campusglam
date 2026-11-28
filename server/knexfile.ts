// The knex CLI (npm run migrate) looks for this file. The real config is in
// src/db/knexConfig.ts so the app build can include it.
import config from "./src/db/knexConfig";

export default config;
