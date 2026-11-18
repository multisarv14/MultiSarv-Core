import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Local la `/api` api server kade (production madhe Firebase Hosting rewrite he karto).
  server: { proxy: { "/api": "http://localhost:8080" } },
  test: { environment: "jsdom" },
});
