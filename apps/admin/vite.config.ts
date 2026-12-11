import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// O painel é publicado em /admin e só é entregue pelo Worker depois do Cloudflare Access.
export default defineConfig({
  base: "/admin/",
  plugins: [react()],
  build: {
    outDir: "../../dist/admin",
    emptyOutDir: true,
    target: "es2022",
  },
  server: {
    port: 5174,
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
