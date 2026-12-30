import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Only Personal runs this build, after the main bundle. Serve a fixed allowlist.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "dist/mobile",
    lib: {
      entry: "src/mobile/main.tsx",
      formats: ["es"],
      fileName: () => "app.js",
      cssFileName: "app",
    },
  },
});
