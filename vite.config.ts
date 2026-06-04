import { defineConfig } from "vite";

// base: "./" keeps asset URLs relative so the static build works on
// GitHub Pages / any sub-path host (e.g. www.saiko.cz/load-organizer/)
// without extra configuration.
export default defineConfig({
  base: "./",
  worker: {
    format: "es",
  },
});
