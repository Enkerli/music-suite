/**
 * Listen and choose (prototype): built on its own, so the workbench's build (and the plugin's WebUI, which is
 * made from it) stays exactly as it was. `npm run build:listen` writes dist/listen/listen.html and its assets.
 * In development, `npx vite` serves it beside the workbench at /listen.html.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { outDir: "dist/listen", rollupOptions: { input: { listen: "listen.html" } } },
});
