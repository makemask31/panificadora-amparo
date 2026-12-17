import { readFile } from "node:fs/promises";
import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const raiz = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: path.join(raiz, "wrangler.jsonc") },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(path.join(raiz, "db", "migrations")),
          TEST_SEED: await readFile(path.join(raiz, "db", "seed", "seed.sql"), "utf8"),
          // Valores falsos, só para exercitar a verificação do Access sem rede.
          ACCESS_TEAM_DOMAIN: "teste.cloudflareaccess.com",
          ACCESS_AUD: "aud-de-teste",
          DEV_ADMIN_BYPASS: "1",
          AMBIENTE: "desenvolvimento",
          // Segredo falso: os testes simulam a resposta do Turnstile (sem rede).
          TURNSTILE_SECRET: "segredo-de-teste",
          // Login com Google de teste: o token e as chaves do Google são simulados nos testes.
          GOOGLE_CLIENT_ID: "123456789-teste.apps.googleusercontent.com",
          GOOGLE_CLIENT_SECRET: "segredo-google-de-teste",
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/preparar-banco.ts"],
  },
});
