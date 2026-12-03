// Runs automatically after `vite build` (see "postbuild" in package.json).
//
// Why this exists: our host (AWS Amplify) can't be told "send every URL to
// index.html". So if someone opens /browse directly, the host looks for a
// file at dist/browse/index.html, doesn't find one, and shows "Not Found".
//
// The fix: copy dist/index.html into a folder for every page, so a real file
// exists at each URL. React Router then reads the URL and shows the right page.
// Amplify does NOT serve 404.html, so a URL only survives a refresh if its
// path is listed below. That's why pages with an ID put it in the query
// string (/provider?id=7, see src/lib/routes.ts): the host ignores the
// query and serves dist/provider/index.html. Clerk's sign-in/sign-up use
// hash routing (/sign-in#/factor-one) for the same reason.

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Every route in src/App.tsx (none of them has a ":id"; ids go in the
// query string).
// NEW PAGES MUST BE ADDED HERE, or opening them directly will show "Not Found".
// "/" is left out because dist/index.html already covers it.
const STATIC_ROUTES = [
  "/sign-in",
  "/sign-up",
  "/browse",
  "/provider",
  "/bookings",
  "/become-a-provider",
  "/account",
  "/dashboard",
];

const distDir = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const indexHtmlPath = join(distDir, "index.html");

if (!existsSync(indexHtmlPath)) {
  console.error(
    `copy-spa-routes: ${indexHtmlPath} not found. Run vite build first.`,
  );
  process.exit(1);
}

// The copies live in subfolders, so asset links must start with "/" (e.g.
// /assets/index.js). A relative link like "./assets/index.js" would point to
// /browse/assets/index.js, which doesn't exist.
const indexHtml = readFileSync(indexHtmlPath, "utf8");
if (/(src|href)="(\.\/|assets\/)/.test(indexHtml)) {
  console.error(
    'copy-spa-routes: dist/index.html has relative asset paths. Set base: "/" in vite.config.ts.',
  );
  process.exit(1);
}

for (const route of STATIC_ROUTES) {
  const folder = join(distDir, route);
  mkdirSync(folder, { recursive: true });
  copyFileSync(indexHtmlPath, join(folder, "index.html"));
}

// Fallback for hosts that serve 404.html for missing files (Amplify doesn't):
// old /providers/:id links, old Clerk sub-paths like /sign-in/factor-one,
// and truly unknown URLs (the app shows NotFoundPage).
copyFileSync(indexHtmlPath, join(distDir, "404.html"));

console.log(
  `copy-spa-routes: copied index.html to ${STATIC_ROUTES.length} routes + 404.html`,
);
