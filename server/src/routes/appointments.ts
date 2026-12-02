import { Router } from "express";
import {
  acceptAppointment,
  cancelAppointment,
  completeAppointment,
  confirmCompletion,
  createAppointment,
  declineAppointment,
  listIncomingAppointments,
  listMyAppointments,
  reportNotCompleted,
} from "../controllers/appointments";
import { requireProvider } from "../middleware/requireProvider";
import { requireUser } from "../middleware/requireUser";

export const appointmentsRouter = Router();

// Clients
appointmentsRouter.post("/api/appointments", requireUser, createAppointment);
appointmentsRouter.get(
  "/api/appointments/mine",
  requireUser,
  listMyAppointments,
);
// After the end time, when the provider didn't press "Mark complete".
appointmentsRouter.post(
  "/api/appointments/:id/confirm-completion",
  requireUser,
  confirmCompletion,
);
appointmentsRouter.post(
  "/api/appointments/:id/report-not-completed",
  requireUser,
  reportNotCompleted,
);

// Providers
appointmentsRouter.get(
  "/api/appointments/incoming",
  requireUser,
  requireProvider,
  listIncomingAppointments,
);
appointmentsRouter.post(
  "/api/appointments/:id/accept",
  requireUser,
  requireProvider,
  acceptAppointment,
);
appointmentsRouter.post(
  "/api/appointments/:id/decline",
  requireUser,
  requireProvider,
  declineAppointment,
);
appointmentsRouter.post(
  "/api/appointments/:id/complete",
  requireUser,
  requireProvider,
  completeAppointment,
);

// Either side of the appointment
appointmentsRouter.post(
  "/api/appointments/:id/cancel",
  requireUser,
  cancelAppointment,
);
