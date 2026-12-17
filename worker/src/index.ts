import { Hono, type Context } from "hono";
import { criarDb } from "./db/cliente";
import { exigirAcesso } from "./middleware/acesso";
import { cabecalhosSeguranca } from "./middleware/seguranca";
import { rotasAdmin } from "./routes/admin";
import { rotasConta } from "./routes/conta";
import { rotasPublicas } from "./routes/publico";
import { limparSessoesVencidas } from "./services/contas";
import { anonimizarPedidosAntigos } from "./services/lgpd";
import { servirMidia } from "./services/midia";
import type { AppEnv } from "./tipos";

/**
 * Entrada do Worker. As páginas e imagens do cardápio são servidas direto pela Cloudflare;
 * só /api/*, /admin*, /assets/* e /media/* passam por aqui (ver run_worker_first no wrangler.jsonc).
 */
const app = new Hono<AppEnv>();

app.use("*", cabecalhosSeguranca);

/**
 * Cardápio e painel são publicados em Workers separados com o mesmo código (SITE no wrangler):
 * no workers.dev o Cloudflare Access só protege o Worker inteiro. Assim o painel fica atrás do Access
 * no endereço dele, e o cardápio público nem responde /admin. Em desenvolvimento, os dois juntos.
 */
const ehPainel = (caminho: string) =>
  caminho === "/admin" ||
  caminho.startsWith("/admin/") ||
  caminho === "/api/admin" ||
  caminho.startsWith("/api/admin/");

app.use("*", async (c, next) => {
  const site: string = c.env.AMBIENTE === "desenvolvimento" ? "" : c.env.SITE;
  const caminho = new URL(c.req.url).pathname;
  if (site === "cardapio" && ehPainel(caminho)) return c.text("Não encontrado.", 404);
  if (site === "painel" && !ehPainel(caminho)) {
    if (caminho === "/") return c.redirect("/admin/", 302);
    if (caminho.startsWith("/api/")) return c.json({ erro: "nao_encontrado" }, 404);
    // Fotos do R2 passam pela rota /media; o resto (imagens do cardápio) vem dos arquivos estáticos.
    if (!caminho.startsWith("/media/")) return c.env.ASSETS.fetch(c.req.raw);
  }
  await next();
});

// Tudo do painel exige Cloudflare Access, inclusive os arquivos do /admin.
app.use("/api/admin/*", exigirAcesso);
app.use("/admin", exigirAcesso);
app.use("/admin/*", exigirAcesso);

app.route("/api/admin", rotasAdmin);
app.route("/api/conta", rotasConta);
app.route("/api", rotasPublicas);
app.all("/api/*", (c) => c.json({ erro: "nao_encontrado" }, 404));

app.get("/admin", (c) => c.redirect("/admin/", 308));
app.get("/admin/*", servirAdmin);

// Fotos, vídeos e legendas enviados pelo painel (R2), com suporte a Range para vídeo.
app.get("/media/*", (c) => servirMidia(c.env.MIDIA, new URL(c.req.url).pathname, c.req.raw));

// Arquivos com hash do cardápio. Passam pelo Worker só para um arquivo inexistente virar 404:
// sem isso, o fallback de SPA devolveria o index.html com o cache de 1 ano dos /assets/,
// e o navegador ficaria preso a esse erro (ex.: logo depois de um deploy).
app.get("/assets/*", async (c) => {
  const resposta = await c.env.ASSETS.fetch(new Request(c.req.url, { method: "GET" }));
  const tipo = resposta.headers.get("Content-Type") ?? "";
  if (!resposta.ok || tipo.includes("text/html")) {
    c.header("Cache-Control", "no-store");
    return c.text("Não encontrado.", 404);
  }
  return resposta;
});

app.notFound((c) => c.json({ erro: "nao_encontrado" }, 404));

app.onError((erro, c) => {
  // Nunca devolve detalhes internos ao cliente.
  // Só o tipo do erro: a mensagem de erro do banco traz os parâmetros da query
  // (nome, telefone, endereço do cliente) e os logs não passam pela limpeza da LGPD.
  console.error("erro_interno", erro.name);
  return c.json({ erro: "erro_interno" }, 500);
});

const ARQUIVO = /\.[a-z0-9]+$/i;

async function servirAdmin(c: Context<AppEnv>): Promise<Response> {
  const url = new URL(c.req.url);
  const ehArquivo = ARQUIVO.test(url.pathname);
  const alvo = ehArquivo ? url : new URL("/admin/", url);
  const original = await c.env.ASSETS.fetch(new Request(alvo, { method: "GET" }));

  // Com o fallback de SPA, um arquivo inexistente voltaria como o index.html do cardápio.
  const tipo = original.headers.get("Content-Type") ?? "";
  if (!original.ok || (ehArquivo && tipo.includes("text/html"))) {
    return c.text("Não encontrado.", 404);
  }

  const resposta = new Response(original.body, original);
  resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
  resposta.headers.set(
    "Cache-Control",
    url.pathname.startsWith("/admin/assets/") ? "private, max-age=31536000, immutable" : "no-store",
  );
  return resposta;
}

export default {
  fetch: app.fetch,
  // Cron diário (wrangler.jsonc → triggers): apaga dados pessoais de pedidos antigos (LGPD).
  scheduled(_evento, env, ctx) {
    const db = criarDb(env.DB);
    ctx.waitUntil(Promise.all([anonimizarPedidosAntigos(db), limparSessoesVencidas(db)]));
  },
} satisfies ExportedHandler<Env>;
