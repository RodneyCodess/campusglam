import type { Request, Response } from "express";

// GET /health: "is this server process up?" for the ECS load balancer's
// health check. Deliberately doesn't query the database: if the database
// had a hiccup, ECS would mark every task unhealthy and replace them, which
// can't fix the database and takes the whole app offline.
export function getHealth(_req: Request, res: Response) {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}
