// Runs automatically after `vite build` (see "postbuild" in package.json).
//
// Why this exists: our host (AWS Amplify) can't be told "send every URL to
// index.html". So if someone opens /browse directly, the host looks for a
// file at dist/browse/index.html, doesn't find one, and shows "Not Found".
//
// The fix: copy dist/index.html into a folder for every page, so a real file
// exists at each URL. React Router then reads the URL and shows the right page.
// Pages with an ID in the URL (like /providers/:id) can't have a folder per ID,
// so they use dist/404.html, which the host serves for any missing file.

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Every static (no ":id") route in src/App.tsx.
// NEW PAGES MUST BE ADDED HERE, or opening them directly will show "Not Found".
// "/" is left out because dist/index.html already covers it.
const STATIC_ROUTES = [
  "/sign-in",
  "/sign-up",
  "/browse",
  "/bookings",
  "/become-a-provider",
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

// Fallback for dynamic routes like /providers/:id, Clerk sub-paths like
// /sign-in/factor-one, and truly unknown URLs (the app shows NotFoundPage).
copyFileSync(indexHtmlPath, join(distDir, "404.html"));

console.log(
  `copy-spa-routes: copied index.html to ${STATIC_ROUTES.length} routes + 404.html`,
);
