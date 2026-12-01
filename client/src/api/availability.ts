import type { Api } from "../hooks/useApi";
import type {
  AvailabilityBlock,
  AvailabilityResponse,
} from "../types/provider";

// The signed-in provider's weekly hours.
export function getMyAvailability(api: Api): Promise<AvailabilityResponse> {
  return api<AvailabilityResponse>("/api/availability/mine");
}

// Replaces the whole weekly schedule. [] means no hours at all.
export function saveMyAvailability(
  api: Api,
  blocks: AvailabilityBlock[],
): Promise<AvailabilityResponse> {
  return api<AvailabilityResponse>("/api/availability/mine", {
    method: "PUT",
    body: {
      blocks: blocks.map(({ day_of_week, start_time, end_time }) => ({
        day_of_week,
        start_time,
        end_time,
      })),
    },
  });
}
