import { useCallback, useEffect, useState } from "react";
import { listMyAppointments } from "../api/appointments";
import {
  BOOKINGS_CHANGED_EVENT,
  loadAllWithStatus,
  needsConfirmation,
} from "../lib/appointments";
import type { MyAppointment } from "../types/provider";
import { useApi } from "./useApi";

const RECHECK_MS = 60_000;

// How many of the signed-in user's bookings are over but still confirmed
// ("Was this appointment completed?" in My bookings). For the count next
// to "My bookings" in the top navigation. Reloads when My bookings changes
// one (BOOKINGS_CHANGED_EVENT) or the tab regains focus, and re-counts
// every minute as appointments end. 0 while loading or on errors: it's
// only a hint.
export function useNeedsConfirmationCount(enabled: boolean): number {
  const api = useApi();
  const [confirmed, setConfirmed] = useState<MyAppointment[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const items = await loadAllWithStatus(
        (params) => listMyAppointments(api, params),
        "confirmed",
      );
      setConfirmed(items);
      setNow(Date.now());
    } catch {
      // Keep the last count.
    }
  }, [api]);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const reload = () => void load();
    window.addEventListener(BOOKINGS_CHANGED_EVENT, reload);
    window.addEventListener("focus", reload);
    const timer = window.setInterval(() => setNow(Date.now()), RECHECK_MS);
    return () => {
      window.removeEventListener(BOOKINGS_CHANGED_EVENT, reload);
      window.removeEventListener("focus", reload);
      window.clearInterval(timer);
    };
  }, [enabled, load]);

  if (!enabled) return 0;
  return confirmed.filter((item) => needsConfirmation(item, now)).length;
}
