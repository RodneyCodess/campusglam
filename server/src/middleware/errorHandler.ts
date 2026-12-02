import type { NextFunction, Request, Response } from "express";

// What gets logged for an unexpected error. Postgres errors carry `detail`
// ("Key (email)=(...) already exists", "Failing row contains (...)") and
// can carry parameters, which would put emails, phone numbers and addresses
// in the logs, so only the safe parts are printed.
function loggable(err: unknown) {
  if (typeof err !== "object" || err === null) return err;
  const { name, message, stack, code, constraint, table, column, routine } =
    err as Record<string, unknown>;
  // A Postgres error message itself never includes row values; the detail
  // and parameters do, and they're left out.
  return { name, message, code, constraint, table, column, routine, stack };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  console.error(loggable(err));
  res.status(500).json({ error: "Internal server error" });
}
