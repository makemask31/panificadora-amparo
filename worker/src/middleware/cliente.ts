import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { defineMiddleware } from "hono/handler";
import { criarDb } from "../db/cliente";
import { clienteDaSessao } from "../services/contas";
import type { AppEnv } from "../tipos";

/** Cookie da sessão do cliente (vira `__Host-amparo_sessao`: só HTTPS, só este site, path /). */
export const COOKIE_SESSAO = "amparo_sessao";

/** Cliente logado neste aparelho, ou `null`. */
export async function idDoCliente(c: Context<AppEnv>): Promise<number | null> {
  const token = getCookie(c, COOKIE_SESSAO, "host");
  return token ? clienteDaSessao(criarDb(c.env.DB), token) : null;
}

/** Rotas da área do cliente: sem sessão válida, 401. */
export const exigirCliente = defineMiddleware<AppEnv>(async (c, next) => {
  const id = await idDoCliente(c);
  if (id === null) {
    return c.json({ erro: "sem_sessao", mensagem: "Entre na sua conta para continuar." }, 401);
  }
  c.set("clienteId", id);
  await next();
});
