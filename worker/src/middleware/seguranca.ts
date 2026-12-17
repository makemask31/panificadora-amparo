import { CABECALHOS_SEGURANCA } from "@amparo/shared";
import { defineMiddleware } from "hono/handler";
import type { AppEnv } from "../tipos";

/**
 * Aplica os cabeçalhos de segurança em toda resposta gerada pelo Worker (API e /admin).
 * Os arquivos estáticos do cardápio recebem os mesmos cabeçalhos pelo `_headers`
 * gerado no build a partir da mesma fonte (@amparo/shared).
 * Obs.: quando houver WebSocket (Fase 4), respostas 101 devem pular esta cópia.
 */
export const cabecalhosSeguranca = defineMiddleware<AppEnv>(async (c, next) => {
  await next();
  const resposta = new Response(c.res.body, c.res);
  for (const [nome, valor] of Object.entries(CABECALHOS_SEGURANCA)) {
    resposta.headers.set(nome, valor);
  }
  const caminho = new URL(c.req.url).pathname;
  // Arquivos enviados pelo painel nunca rodam nada, mesmo se alguém conseguir um arquivo "poliglota".
  if (caminho.startsWith("/media/")) {
    resposta.headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
  }
  if (caminho.startsWith("/api/")) {
    resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  // Nada do painel (inclusive 403 e redirecionamentos) pode ficar em cache compartilhado.
  const ehPainel = caminho === "/admin" || caminho.startsWith("/admin/");
  const ehApiPainel = caminho === "/api/admin" || caminho.startsWith("/api/admin/");
  // A área do cliente também: dados pessoais nunca em cache.
  const ehConta = caminho === "/api/conta" || caminho.startsWith("/api/conta/");
  if ((ehPainel && !caminho.startsWith("/admin/assets/")) || ehApiPainel || ehConta) {
    resposta.headers.set("Cache-Control", "no-store");
  }
  c.res = resposta;
});
