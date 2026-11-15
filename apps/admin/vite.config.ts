import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  define:{__AUTO1_PUBLIC_SITE_URL__:JSON.stringify(process.env.PUBLIC_SITE_URL??"")},
  server: { proxy: { "/api": { target: process.env.CORE_API_URL ?? "http://127.0.0.1:8080", changeOrigin: true } } },
});
