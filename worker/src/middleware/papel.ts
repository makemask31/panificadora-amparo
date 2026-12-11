import type { Papel } from "@amparo/shared";
import { and, eq } from "drizzle-orm";
import { defineMiddleware } from "hono/handler";
import { criarDb } from "../db/cliente";
import { usuariosAdmin } from "../db/schema";
import type { AppEnv } from "../tipos";

/**
 * Autorização do painel. O Cloudflare Access diz QUEM é (e-mail); esta tabela diz O QUE pode.
 * E-mail autenticado mas fora da tabela (ou desativado) não faz nada.
 * Roda depois do `exigirAcesso`.
 */
export function exigirPapel(...permitidos: Papel[]) {
  return defineMiddleware<AppEnv>(async (c, next) => {
    const usuario = c.get("usuarioAdmin");
    let papel = usuario.papel;
    if (!papel) {
      const linha = await criarDb(c.env.DB)
        .select({ papel: usuariosAdmin.papel })
        .from(usuariosAdmin)
        .where(and(eq(usuariosAdmin.email, usuario.email), eq(usuariosAdmin.ativo, true)))
        .get();
      papel = linha?.papel;
      if (papel) c.set("usuarioAdmin", { ...usuario, papel });
    }
    if (!papel || !permitidos.includes(papel)) {
      return c.json(
        { erro: "sem_permissao", mensagem: "Seu usuário não tem permissão para isto." },
        403,
      );
    }
    await next();
  });
}

/**
 * Alterações no painel só do próprio site: bloqueia formulário/JS de outro site usando a sessão
 * do Access que está no navegador da padaria (CSRF).
 */
export const exigirMesmaOrigem = defineMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD") {
    await next();
    return;
  }
  if (c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ erro: "origem_nao_permitida" }, 403);
  }
  await next();
});
