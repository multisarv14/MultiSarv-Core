import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Prati build cha unique id — `version.json` madhe jato, app madhe compile hoto; ughadlelya tab la navin version olkhayla. */
const BUILD_ID = `${Date.now().toString(36)}-${process.env.GITHUB_SHA?.slice(0, 7) ?? "local"}`;

export default defineConfig({
  define: { "import.meta.env.VITE_BUILD_ID": JSON.stringify(BUILD_ID) },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "emit-version-json",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ id: BUILD_ID }) });
      },
    },
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: { port: 5173 },
  build: {
    sourcemap: false,
    // Firebase SDK (~180 kB gzip, messaging sobat) ekach cached chunk — warning apekshit.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Firebase SDK vegla chunk — browser cache madhe rahto, app update la parat download nahi.
        // Recharts mudam vegla nahi: to fakt Dashboard chunk sobat lazy yeto.
        // Storage ani Messaging (push) mudam vegle: te garaj padlyavarach (dynamic import) yetat.
        manualChunks(id) {
          if (/node_modules\/(@firebase\/|firebase\/)(storage|messaging|installations)/.test(id)) return undefined;
          if (id.includes("node_modules/firebase") || id.includes("node_modules/@firebase")) return "firebase";
        },
      },
    },
  },
});
