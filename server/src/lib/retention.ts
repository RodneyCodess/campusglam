import { env } from "../env";
import { DELETED_PROVIDER_NAME, DELETED_USER_NAME } from "./names";

// A shut-down business (provider_profiles.closed_at set) can be reopened
// for CLOSED_RETENTION_DAYS days (default 7). After that it counts as
// deleted everywhere, even before the purge job (db/purge.ts) has removed
// its data.
export const CLOSED_RETENTION_DAYS = env.closedRetentionDays;

// SQL: true when the profile's reopen window has passed. `table` is the
// provider_profiles table name or alias in the query. The day count is a
// whole number checked in env.ts, so it's safe to put in the SQL text.
export function expiredClosedSql(table = "provider_profiles"): string {
  return `(${table}.closed_at IS NOT NULL AND ${table}.closed_at <= now() - make_interval(days => ${CLOSED_RETENTION_DAYS}))`;
}

// The last moment a business closed at `closedAt` can be reopened.
export function reopenDeadline(closedAt: Date): Date {
  return new Date(
    closedAt.getTime() + CLOSED_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );
}

// SQL: the provider is gone (deleted account, or a shut-down business past
// its reopen window). `users` and `profiles` are the table aliases.
export function providerGoneSql(users: string, profiles: string): string {
  return `(${users}.deleted_at IS NOT NULL OR ${expiredClosedSql(profiles)})`;
}

// SQL: the provider's name as clients see it. A deleted account shows
// "Deleted user"; a purged placeholder (named "Deleted provider", see
// db/purge.ts) keeps that name; a business past its reopen window that
// isn't purged yet also shows "Deleted provider".
export function providerNameSql(users: string, profiles: string): string {
  return `CASE
    WHEN ${users}.deleted_at IS NOT NULL THEN COALESCE(NULLIF(${users}.full_name, ''), '${DELETED_USER_NAME}')
    WHEN ${expiredClosedSql(profiles)} THEN '${DELETED_PROVIDER_NAME}'
    ELSE ${users}.full_name
  END`;
}
