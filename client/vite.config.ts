import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Absolute asset paths (/assets/...) so the index.html copies made by
  // scripts/copy-spa-routes.mjs still load JS and CSS from subfolders.
  base: "/",
});
