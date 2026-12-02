// Runs the closed-business purge once (the server also runs it on start
// and every 6 hours): deletes shut-down businesses whose reopen window
// (CLOSED_RETENTION_DAYS, default 7) has passed. See src/db/purge.ts.
//
//   npm run purge:closed   (from server/)
//
// To test: CLOSED_RETENTION_DAYS=0 npm run purge:closed purges every
// closed business right away. Prints counts only.
import "dotenv/config";
import "../src/env";
import { db } from "../src/db/knex";
import { purgeClosedProviders } from "../src/db/purge";

purgeClosedProviders()
  .then(({ purged, skipped, failed }) => {
    console.log(
      `Closed-business purge: ${purged} purged, ${skipped} skipped, ${failed} failed.`,
    );
    process.exitCode = failed > 0 ? 1 : 0;
  })
  .catch((err) => {
    console.error(
      `Closed-business purge failed: ${err instanceof Error ? err.message : "unknown error"}`,
    );
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
