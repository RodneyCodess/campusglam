// Service categories: labels, display order and suggested service names.
// The values must match SERVICE_CATEGORIES in
// server/src/validation/services.ts.
import type { ServiceAudience } from "../types/provider";

export const SERVICE_CATEGORIES = [
  "braids",
  "makeup",
  "nails",
  "lashes",
  "haircut",
  "skincare",
  "hair",
  "locs",
  "other",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export function isServiceCategory(value: string): value is ServiceCategory {
  return (SERVICE_CATEGORIES as readonly string[]).includes(value);
}

// Used for section headings and chips.
export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  haircut: "Haircuts",
  hair: "Hair styling",
  braids: "Braids",
  locs: "Locs",
  nails: "Nails",
  lashes: "Lashes",
  makeup: "Makeup",
  skincare: "Skincare",
  other: "Other services",
};

// Order of category sections on profiles and in the dashboard.
export const CATEGORY_ORDER: readonly ServiceCategory[] = [
  "haircut",
  "hair",
  "braids",
  "locs",
  "nails",
  "lashes",
  "makeup",
  "skincare",
  "other",
];

// The label for any category string, including ones this client doesn't
// know yet.
export function categoryLabel(category: string): string {
  return isServiceCategory(category) ? CATEGORY_LABELS[category] : category;
}

// Groups items by category in CATEGORY_ORDER, keeping each group's original
// order. Only categories with items are returned; unknown categories go last.
export function groupByCategory<T extends { category: string }>(
  items: readonly T[],
): { category: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.category);
    if (group) group.push(item);
    else groups.set(item.category, [item]);
  }
  const rank = (category: string) => {
    const index = CATEGORY_ORDER.indexOf(category as ServiceCategory);
    return index === -1 ? CATEGORY_ORDER.length : index;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([category, groupItems]) => ({ category, items: groupItems }));
}

// Who a service is for. Only shown and asked for haircuts.
export const AUDIENCE_LABELS: Record<ServiceAudience, string> = {
  mens: "Men's",
  womens: "Women's",
  all: "Everyone",
};

export const AUDIENCE_OPTIONS: readonly ServiceAudience[] = [
  "all",
  "mens",
  "womens",
];

// Quick-pick service names for the "Add a service" form. Client-only
// suggestions; providers can type any title.
export const SUGGESTED_SERVICES: Record<ServiceCategory, readonly string[]> = {
  haircut: [
    "Trim",
    "Fade",
    "Lineup",
    "Bang trim",
    "Beard trim",
    "Cut and style",
  ],
  hair: ["Silk press", "Blowout", "Wash and style", "Curl set", "Updo"],
  braids: [
    "Knotless braids",
    "Box braids",
    "Cornrows",
    "Twists",
    "Feed-in braids",
    "Braid takedown",
  ],
  locs: ["Starter locs", "Retwist", "Loc style", "Loc repair"],
  nails: [
    "Gel manicure",
    "Full set",
    "Fill",
    "Pedicure",
    "Nail art",
    "Removal",
  ],
  lashes: [
    "Classic set",
    "Hybrid set",
    "Volume set",
    "Lash lift",
    "Lash fill",
    "Lash removal",
  ],
  makeup: ["Full glam", "Natural look", "Event makeup", "Photo-ready makeup"],
  skincare: ["Express facial", "Deep-cleansing facial", "Brow shaping"],
  other: ["Brow shaping", "Consultation"],
};
