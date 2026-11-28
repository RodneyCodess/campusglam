import type { Request, Response } from "express";

// GET /health: "is this server process up?" for App Runner's health check.
// Deliberately doesn't query the database: if the database had a hiccup,
// App Runner would mark every server unhealthy and restart them, which
// can't fix the database and takes the whole app offline.
export function getHealth(_req: Request, res: Response) {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}
