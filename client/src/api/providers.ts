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
    // Lists (category) go comma-separated: category=braids,nails.
    const text = Array.isArray(value) ? value.join(",") : value;
    if (text !== undefined && text !== "") {
      search.set(key, String(text));
    }
  }
  const query = search.toString();
  return api<ListProvidersResponse>(
    query ? `/api/providers?${query}` : "/api/providers",
  );
}
