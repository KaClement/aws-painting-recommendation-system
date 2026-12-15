import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The backend serves /api and the downloaded images at /images.
const target = process.env.API_PROXY_TARGET ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": target, "/images": target },
  },
});
