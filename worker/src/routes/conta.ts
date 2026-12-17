import { enderecoEntradaSchema, perfilEntradaSchema } from "@amparo/shared";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { z } from "zod";
import { criarDb } from "../db/cliente";
import { COOKIE_SESSAO, exigirCliente } from "../middleware/cliente";
import { exigirMesmaOrigem } from "../middleware/papel";
import * as contas from "../services/contas";
import {
  aleatorio,
  configGoogle,
  desafioPkce,
  trocarCodigo,
  urlDoGoogle,
} from "../services/google";
import type { AppEnv } from "../tipos";
import { chaveDeRede } from "./publico";

/** Cookie temporário do login (state + verificador PKCE + nonce), 10 minutos. */
const COOKIE_LOGIN = "amparo_login";
const VALOR_LOGIN = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{22})$/;

const cookieSeguro = {
  prefix: "host",
  path: "/",
  secure: true,
  httpOnly: true,
  sameSite: "Lax",
} as const;

async function dentroDoLimite(c: Context<AppEnv>, etapa: string): Promise<boolean> {
  const rede = chaveDeRede(c.req.header("CF-Connecting-IP") ?? null);
  const { success } = await c.env.LIMITE_LOGIN.limit({ key: `${etapa}:${rede}` });
  return success;
}

/** Comparação em tempo constante (não revela quantos caracteres bateram). */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

const voltar = (c: Context<AppEnv>, resultado: string) => c.redirect(`/?login=${resultado}`, 303);
const retorno = (c: Context<AppEnv>) => `${new URL(c.req.url).origin}/api/conta/google/retorno`;

async function ler<T extends z.ZodType>(c: Context<AppEnv>, schema: T) {
  if (!(c.req.header("Content-Type") ?? "").startsWith("application/json")) {
    return c.json({ erro: "formato_invalido" }, 415);
  }
  let bruto: unknown;
  try {
    bruto = await c.req.json();
  } catch {
    return c.json({ erro: "json_invalido" }, 400);
  }
  const leitura = schema.safeParse(bruto);
  if (!leitura.success) {
    const primeira = leitura.error.issues[0];
    return c.json(
      {
        erro: "dados_invalidos",
        mensagem:
          primeira && primeira.code !== "unrecognized_keys"
            ? primeira.message
            : "Confira os dados e tente de novo.",
      },
      400,
    );
  }
  return leitura.data;
}

async function responder(c: Context<AppEnv>, acao: () => Promise<unknown>) {
  try {
    const dados = await acao();
    return dados === undefined ? c.body(null, 204) : c.json(dados);
  } catch (erro) {
    if (erro instanceof contas.ErroConta) {
      return c.json({ erro: erro.codigo, mensagem: erro.mensagemCliente }, erro.status);
    }
    throw erro;
  }
}

function idDaRota(c: Context<AppEnv>): number | null {
  const id = Number(c.req.param("id"));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const limite = bodyLimit({
  maxSize: 4 * 1024,
  onError: (c) => c.json({ erro: "dados_grandes_demais" }, 413),
});

/** Área do cliente: login com Google, perfil, endereços e "meus pedidos". Tudo `no-store`. */
export const rotasConta = new Hono<AppEnv>()
  // 1. Vai para o Google. Nenhum endereço de volta vem de fora (sem redirecionamento aberto).
  .get("/entrar", async (c) => {
    const config = configGoogle(c.env);
    if (!config) return voltar(c, "indisponivel");
    if (!(await dentroDoLimite(c, "entrar"))) return voltar(c, "espere");

    const state = aleatorio(16);
    const verificador = aleatorio(32);
    const nonce = aleatorio(16);
    setCookie(c, COOKIE_LOGIN, `${state}.${verificador}.${nonce}`, {
      ...cookieSeguro,
      maxAge: 600,
    });
    return c.redirect(
      urlDoGoogle({
        clientId: config.clientId,
        redirectUri: retorno(c),
        state,
        nonce,
        desafio: await desafioPkce(verificador),
      }),
      302,
    );
  })

  // 2. Volta do Google: confere o state, troca o código e abre a sessão.
  .get("/google/retorno", async (c) => {
    const config = configGoogle(c.env);
    const guardado = VALOR_LOGIN.exec(getCookie(c, COOKIE_LOGIN, "host") ?? "");
    deleteCookie(c, COOKIE_LOGIN, cookieSeguro);
    if (!config) return voltar(c, "indisponivel");
    if (c.req.query("error")) return voltar(c, "cancelado");
    // Cada volta custa uma chamada ao Google: também tem limite.
    if (!(await dentroDoLimite(c, "retorno"))) return voltar(c, "espere");

    const code = c.req.query("code") ?? "";
    const [, state, verificador, nonce] = guardado ?? [];
    if (!state || !verificador || !nonce || !iguais(c.req.query("state") ?? "", state)) {
      return voltar(c, "erro");
    }
    if (!code || code.length > 2048) return voltar(c, "erro");

    let identidade;
    try {
      identidade = await trocarCodigo(config, {
        code,
        redirectUri: retorno(c),
        verificador,
        nonce,
      });
    } catch (erro) {
      // Só o motivo (fixo, sem dados do cliente).
      console.error("login_google_falhou", erro instanceof Error ? erro.message : "desconhecido");
      return voltar(c, "erro");
    }
    const db = criarDb(c.env.DB);
    const clienteId = await contas.entrarComGoogle(db, identidade);
    const token = await contas.criarSessao(db, clienteId);
    setCookie(c, COOKIE_SESSAO, token, { ...cookieSeguro, maxAge: 60 * 60 * 24 * 30 });
    return voltar(c, "ok");
  })

  // Daqui para baixo: só do próprio site (CSRF) e corpo pequeno.
  .use("*", exigirMesmaOrigem, limite)

  .post("/sair", async (c) => {
    const token = getCookie(c, COOKIE_SESSAO, "host");
    if (token) await contas.encerrarSessao(criarDb(c.env.DB), token);
    deleteCookie(c, COOKIE_SESSAO, cookieSeguro);
    return c.body(null, 204);
  })

  .use("*", exigirCliente)

  .get("/", (c) => responder(c, () => contas.carregarConta(criarDb(c.env.DB), c.get("clienteId"))))

  .patch("/", async (c) => {
    const dados = await ler(c, perfilEntradaSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => contas.salvarPerfil(criarDb(c.env.DB), c.get("clienteId"), dados));
  })

  .get("/pedidos", (c) =>
    responder(c, () => contas.listarPedidosCliente(criarDb(c.env.DB), c.get("clienteId"))),
  )

  .post("/enderecos", async (c) => {
    const dados = await ler(c, enderecoEntradaSchema);
    if (dados instanceof Response) return dados;
    return responder(c, async () => ({
      id: await contas.criarEndereco(criarDb(c.env.DB), c.get("clienteId"), dados),
    }));
  })

  .patch("/enderecos/:id", async (c) => {
    const id = idDaRota(c);
    if (id === null) return c.json({ erro: "nao_encontrado" }, 404);
    const dados = await ler(c, enderecoEntradaSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () =>
      contas.editarEndereco(criarDb(c.env.DB), c.get("clienteId"), id, dados),
    );
  })

  .delete("/enderecos/:id", (c) => {
    const id = idDaRota(c);
    if (id === null) return c.json({ erro: "nao_encontrado" }, 404);
    return responder(c, () => contas.excluirEndereco(criarDb(c.env.DB), c.get("clienteId"), id));
  })

  // LGPD: o cliente apaga a própria conta.
  .delete("/", (c) =>
    responder(c, async () => {
      await contas.excluirConta(criarDb(c.env.DB), c.get("clienteId"));
      deleteCookie(c, COOKIE_SESSAO, cookieSeguro);
    }),
  );
