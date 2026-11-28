import "dotenv/config";
// Must stay second: exits with a clear message if settings are missing,
// before anything below tries to use them.
import { env } from "./env";
import { clerkMiddleware } from "@clerk/express";
import cors from "cors";
import express from "express";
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

app.listen(env.port, () => {
  console.log(`Server listening on http://localhost:${env.port}`);
});
