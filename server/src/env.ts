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
    required.push("CORS_ORIGINS", "STORAGE_BUCKET", "STORAGE_REGION");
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

  const storage = loadStorage(problems);

  // How many days a shut-down business can still be reopened before its
  // data is deleted for good (see src/db/purge.ts). Low values are for
  // testing; 0 means "expired as soon as it's closed".
  const retentionText = process.env.CLOSED_RETENTION_DAYS?.trim() || "7";
  const closedRetentionDays = Number(retentionText);
  if (!/^\d+$/.test(retentionText) || closedRetentionDays > 3650) {
    problems.push(
      `CLOSED_RETENTION_DAYS must be a whole number of days from 0 to 3650 (got "${retentionText}")`,
    );
  }

  if (problems.length > 0) {
    console.error(
      "The server can't start. Fix these environment variables:\n" +
        problems.map((problem) => `  - ${problem}`).join("\n"),
    );
    process.exit(1);
  }

  return { port, corsOrigins, isProduction, storage, closedRetentionDays };
}

// An optional URL setting: undefined if unset, without a trailing slash.
function optionalUrl(name: string, problems: string[]) {
  const value = process.env[name]?.trim();
  if (!value) return undefined;
  if (!/^https?:\/\/[^/\s]+/.test(value)) {
    problems.push(`${name} must be a URL like https://example.com`);
  }
  return value.replace(/\/+$/, "");
}

// Photo storage (S3, or SeaweedFS locally). Required in production. In
// development, leaving STORAGE_BUCKET and STORAGE_REGION both unset turns
// photo uploads off: those endpoints answer 503 and the rest works.
function loadStorage(problems: string[]) {
  const bucket = process.env.STORAGE_BUCKET?.trim();
  const region = process.env.STORAGE_REGION?.trim();
  // Only for local S3-compatible storage. Unset on AWS.
  const endpoint = optionalUrl("STORAGE_ENDPOINT", problems);
  // Where browsers load photos from. Defaults to the bucket's own address;
  // set it to a CDN (e.g. CloudFront) later without touching any data.
  const publicUrlOverride = optionalUrl("STORAGE_PUBLIC_URL", problems);

  if (!bucket || !region) {
    // In production the missing names are already listed above.
    if (!isProduction && (bucket || region)) {
      problems.push(
        "Set both STORAGE_BUCKET and STORAGE_REGION (or neither, to turn photo uploads off)",
      );
    }
    return null;
  }

  // Local storage needs its keys in .env. On AWS, leave them out: the SDK
  // uses the ECS task role instead.
  if (
    endpoint &&
    (!process.env.AWS_ACCESS_KEY_ID?.trim() ||
      !process.env.AWS_SECRET_ACCESS_KEY?.trim())
  ) {
    problems.push(
      "STORAGE_ENDPOINT is set, so AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are needed too (the local storage keys)",
    );
  }

  const publicUrl =
    publicUrlOverride ??
    (endpoint
      ? `${endpoint}/${bucket}`
      : `https://${bucket}.s3.${region}.amazonaws.com`);

  return { bucket, region, endpoint, publicUrl };
}

export const env = loadEnv();
