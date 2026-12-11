import { defineConfig } from "drizzle-kit";

// Rodar a partir da raiz do projeto: `npm run db:generate`.
// As migrations geradas vão para db/migrations e são aplicadas pelo `wrangler d1 migrations apply`.
export default defineConfig({
  dialect: "sqlite",
  schema: "./worker/src/db/schema.ts",
  out: "./db/migrations",
});
