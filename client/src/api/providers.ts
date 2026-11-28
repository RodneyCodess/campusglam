import type { Api } from "../hooks/useApi";
import type {
  ListProvidersParams,
  ListProvidersResponse,
} from "../types/provider";

// The browse feed. Pass the function from useApi():
//   const api = useApi();
//   const { providers } = await listProviders(api, { q: "braids", limit: 12 });
export function listProviders(
  api: Api,
  params: ListProvidersParams = {},
): Promise<ListProvidersResponse> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return api<ListProvidersResponse>(
    query ? `/api/providers?${query}` : "/api/providers",
  );
}
