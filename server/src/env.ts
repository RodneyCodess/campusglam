// Checks environment variables once, when the server starts, so a missing
// setting stops the server with a clear message instead of failing later
// on the first request. index.ts imports this before anything else.

const isProduction = process.env.NODE_ENV === "production";

// The client's Vite dev server; the default when CORS_ORIGINS isn't set
// outside production.
const DEV_CORS_ORIGINS = ["http://localhost:5173"];

// "https://a.com, https://b.com/" -> ["https://a.com", "https://b.com"].
// Returns the entries that aren't a bare origin (scheme://host[:port]) in
// `invalid`, e.g. "a.com" (no scheme) or "https://a.com/app" (has a path).
function parseOrigins(value: string) {
  const origins: string[] = [];
  const invalid: string[] = [];
  for (const raw of value.split(",")) {
    const entry = raw.trim().replace(/\/$/, "");
    if (entry === "") continue;
    try {
      const { origin } = new URL(entry);
      if (origin === entry) {
        origins.push(entry);
        continue;
      }
    } catch {
      // not a URL at all; reported below
    }
    invalid.push(raw.trim());
  }
  return { origins, invalid };
}

function loadEnv() {
  const problems: string[] = [];

  const required = [
    "DATABASE_URL",
    "CLERK_SECRET_KEY",
    "CLERK_PUBLISHABLE_KEY",
  ];
  if (isProduction) {
    required.push("CORS_ORIGINS");
  }
  for (const name of required) {
    if (!process.env[name]?.trim()) {
      problems.push(`${name} is missing`);
    }
  }

  const portText = process.env.PORT?.trim() || "4000";
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port < 1 || port > 65535) {
    problems.push(
      `PORT must be a whole number from 1 to 65535 (got "${portText}")`,
    );
  }

  let corsOrigins = DEV_CORS_ORIGINS;
  const corsText = process.env.CORS_ORIGINS?.trim();
  if (corsText) {
    const { origins, invalid } = parseOrigins(corsText);
    if (invalid.length > 0) {
      problems.push(
        `CORS_ORIGINS has entries that aren't origins like https://example.com: ${invalid.join(", ")}`,
      );
    }
    corsOrigins = origins;
  }

  const ssl = process.env.DATABASE_SSL?.trim();
  if (ssl && ssl !== "true" && ssl !== "false") {
    problems.push(`DATABASE_SSL must be "true" or "false" (got "${ssl}")`);
  }

  if (problems.length > 0) {
    console.error(
      "The server can't start. Fix these environment variables:\n" +
        problems.map((problem) => `  - ${problem}`).join("\n"),
    );
    process.exit(1);
  }

  return { port, corsOrigins, isProduction };
}

export const env = loadEnv();
