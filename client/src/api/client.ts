const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

// Thrown when the server answers with a non-2xx status.
// `status` is the HTTP status code (401, 403, 404, ...). For validation
// errors (400 "Invalid request"), `details` holds the per-field and other
// messages from the body, e.g. ["Price must be more than 0"].
export class ApiError extends Error {
  status: number;
  details: string[];

  constructor(status: number, message: string, details: string[] = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Collects the messages from a 400 body's `fields` and `other`.
function validationDetails(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const messages: string[] = [];
  const { fields, other } = data as { fields?: unknown; other?: unknown };
  if (fields && typeof fields === "object") {
    for (const list of Object.values(fields)) {
      if (Array.isArray(list)) messages.push(...list.map(String));
    }
  }
  if (Array.isArray(other)) messages.push(...other.map(String));
  return [...new Set(messages)];
}

// The text to show people for a failed request: the server's `error`, or the
// field messages for a validation error. Network failures get `fallback`.
export function errorMessage(
  err: unknown,
  fallback = "Something went wrong. Check your connection and try again.",
): string {
  if (err instanceof ApiError) {
    return err.details.length > 0 ? err.details.join(" ") : err.message;
  }
  return fallback;
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  // Sent as JSON. Leave out for requests with no body.
  body?: unknown;
  // Clerk session token from `await getToken()` (useAuth). Leave out for
  // public routes.
  token?: string | null;
}

// The one helper for calling our server. Example:
//   const token = await getToken();
//   const me = await apiFetch<User>("/api/users/me", { token });
export async function apiFetch<T>(
  path: string,
  { method = "GET", body, token }: ApiFetchOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // Our server sends errors as { error: "..." }; fall back to null when the
  // body is empty or not JSON.
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const serverMessage =
      data && typeof data === "object" && "error" in data
        ? String(data.error)
        : null;
    throw new ApiError(
      response.status,
      serverMessage ??
        `${method} ${path} failed with status ${response.status}`,
      validationDetails(data),
    );
  }

  return data as T;
}
