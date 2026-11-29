// Shared display helpers. CampusGlam runs on New York time, so every date and
// time shown to people is formatted in America/New_York, whatever the
// browser's own time zone is.

export const TIME_ZONE = "America/New_York";

const DAY_MS = 24 * 60 * 60 * 1000;
// A provider is "New" for 14 days after their profile is created. Same rule
// as the server's new_only filter (docs/api.md).
export const NEW_PROVIDER_DAYS = 14;

// "25.00" -> "$25", "19.99" -> "$19.99", "25.5" -> "$25.50"
export function formatPrice(price: string | number): string {
  const amount = Number(price);
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

// 45 -> "45 min", 60 -> "1 hr", 90 -> "1 hr 30 min"
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

// "Crown & Coil" -> "CC", "Fade Lab" -> "FL", "Jordan" -> "J"
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word))
    .slice(0, 2)
    .map((word) => word.match(/[A-Za-z0-9]/)![0].toUpperCase())
    .join("");
}

// "4.3 · 3 reviews", "5.0 · 1 review", or "No reviews yet" (never 0 stars).
export function ratingText(
  ratingAvg: number | null,
  reviewCount: number,
): string {
  if (ratingAvg === null || reviewCount === 0) {
    return "No reviews yet";
  }
  const noun = reviewCount === 1 ? "review" : "reviews";
  return `${ratingAvg.toFixed(1)} · ${reviewCount} ${noun}`;
}

// True for providers created less than 14 days ago (the "New" badge).
export function isNewProvider(createdAt: string, now = Date.now()): boolean {
  return now - new Date(createdAt).getTime() < NEW_PROVIDER_DAYS * DAY_MS;
}

const YEAR = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  timeZone: TIME_ZONE,
});
const DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: TIME_ZONE,
});
const DAY_WITH_YEAR = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: TIME_ZONE,
});
const TIME = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: TIME_ZONE,
});

// "Sat, Nov 28", with the year added when it isn't this year
// ("Mon, Jan 4, 2027"). New York calendar day.
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return YEAR.format(date) === YEAR.format(new Date())
    ? DAY.format(date)
    : DAY_WITH_YEAR.format(date);
}

// "3:00 PM", New York time.
export function formatTime(iso: string): string {
  return TIME.format(new Date(iso));
}

// "Nov 20, 2026", New York time. For reviews and other past dates.
export function formatShortDate(iso: string): string {
  return SHORT_DATE.format(new Date(iso));
}

// "Sat, Nov 28 · 3:00 PM – 4:00 PM", New York time.
export function formatTimeRange(startIso: string, endIso: string): string {
  return `${formatDate(startIso)} · ${formatTime(startIso)} – ${formatTime(endIso)}`;
}

// "10:00" -> "10:00 AM", "13:30" -> "1:30 PM", "24:00" -> "Midnight".
// For weekly hours, which are New York wall-clock times.
export function formatClock(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  if (hours === 24 || (hours === 0 && minutes === 0)) return "Midnight";
  const suffix = hours < 12 ? "AM" : "PM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}
