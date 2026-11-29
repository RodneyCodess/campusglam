import "dotenv/config";
// Must stay second: exits with a clear message if settings are missing,
// before anything below tries to use them.
import { env } from "./env";
import { clerkMiddleware } from "@clerk/express";
import cors from "cors";
import express from "express";
import { db } from "./db/knex";
import { appointmentsRouter } from "./routes/appointments";
import { availabilityRouter } from "./routes/availability";
import { healthRouter } from "./routes/health";
import { providersRouter } from "./routes/providers";
import { reviewsRouter } from "./routes/reviews";
import { servicesRouter } from "./routes/services";
import { usersRouter } from "./routes/users";
import { notFound } from "./middleware/notFound";
import { errorHandler } from "./middleware/errorHandler";

const app = express();

// Only these websites may call the API from a browser. Requests without an
// Origin header (curl, AWS health checks, server-to-server) aren't affected.
// No `credentials`: we send Bearer tokens, not cookies.
app.use(cors({ origin: env.corsOrigins }));

// Before Clerk and every auth check, so load balancer health checks never
// need a login and never wait on Clerk.
app.use(healthRouter);

app.use(express.json());
app.use(clerkMiddleware());

app.use(usersRouter);
app.use(providersRouter);
app.use(servicesRouter);
app.use(availabilityRouter);
app.use(appointmentsRouter);
app.use(reviewsRouter);

app.use(notFound);
app.use(errorHandler);

const server = app.listen(env.port, () => {
  console.log(`Server listening on http://localhost:${env.port}`);
});

// Clean shutdown. ECS (and `docker stop`) sends SIGTERM, waits (30 seconds
// on ECS), then force-kills. Without a handler, Node running as a
// container's main process would ignore SIGTERM and always get killed.
// So: stop accepting new connections, let requests in progress finish,
// close the database pool, then exit. Ctrl+C (SIGINT) does the same.
const SHUTDOWN_TIMEOUT_MS = 10_000;

function shutdown(signal: NodeJS.Signals) {
  console.log(`${signal} received, shutting down...`);
  // If something hangs (e.g. a very slow request), give up before ECS's
  // own deadline. unref() so this timer alone doesn't keep Node running.
  setTimeout(() => {
    console.error("Shutdown took too long; exiting anyway.");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  server.close(() => {
    db.destroy()
      .catch((err) => console.error("Couldn't close the database pool:", err))
      .finally(() => {
        console.log("Shutdown complete.");
        process.exit(0);
      });
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
