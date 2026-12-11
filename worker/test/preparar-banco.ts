import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Mesmas migrations e mesma carga inicial que vão para produção.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

const comandos = env.TEST_SEED.split(/\r?\n/)
  .filter((linha) => !linha.trimStart().startsWith("--"))
  .join("\n")
  .split(/;\s*(?:\n|$)/)
  .map((comando) => comando.trim())
  .filter((comando) => comando.length > 0);

await env.DB.batch(comandos.map((comando) => env.DB.prepare(comando)));
