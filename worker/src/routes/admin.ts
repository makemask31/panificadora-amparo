import {
  MIDIA_ACEITA,
  categoriaAdminSchema,
  configAdminSchema,
  impressaoSchema,
  mesaAdminSchema,
  mesaAtualizarSchema,
  opcaoAdminSchema,
  produtoAdminParcialSchema,
  produtoAdminSchema,
  reelAdminParcialSchema,
  reelAdminSchema,
  statusPedidoSchema,
  usuarioAdminSchema,
  zonaAdminSchema,
} from "@amparo/shared";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ZodType } from "zod";
import { criarDb } from "../db/cliente";
import { exigirMesmaOrigem, exigirPapel } from "../middleware/papel";
import * as admin from "../services/admin";
import { conteudoConfere, ehTipoAceito, novaChave } from "../services/midia";
import type { AppEnv } from "../tipos";

type Ctx = Context<AppEnv>;

/** Lê e valida o JSON do corpo; devolve `null` e já responde 400 se não servir. */
async function ler<T>(c: Ctx, schema: ZodType<T>): Promise<T | Response> {
  let bruto: unknown;
  try {
    bruto = await c.req.json();
  } catch {
    return c.json({ erro: "json_invalido", mensagem: "Dados inválidos." }, 400);
  }
  const leitura = schema.safeParse(bruto);
  if (!leitura.success) {
    const problema = leitura.error.issues[0];
    const campo = problema?.path.join(".") ?? "";
    return c.json(
      { erro: "dados_invalidos", mensagem: `Confira o campo ${campo || "do formulário"}.` },
      400,
    );
  }
  return leitura.data;
}

function idDaRota(c: Ctx): number | null {
  const id = Number(c.req.param("id"));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Executa a ação e traduz ErroAdmin em resposta com mensagem para a tela. */
async function responder(c: Ctx, acao: () => Promise<unknown>, status: 200 | 201 = 200) {
  try {
    const resultado = await acao();
    return c.json(resultado ?? { ok: true }, status);
  } catch (erro) {
    if (erro instanceof admin.ErroAdmin) {
      return c.json({ erro: erro.codigo, mensagem: erro.mensagemCliente }, erro.status);
    }
    throw erro;
  }
}

const naoEncontrado = (c: Ctx) => c.json({ erro: "nao_encontrado" }, 404);
const email = (c: Ctx) => c.get("usuarioAdmin").email;
const dono = exigirPapel("dono");
const equipe = exigirPapel("dono", "cozinha");
const MAIOR_ARQUIVO = Math.max(...Object.values(MIDIA_ACEITA).map((m) => m.maximo));

/** Rotas do painel. Todas passam antes pelo `exigirAcesso` (ver index.ts). */
export const rotasAdmin = new Hono<AppEnv>()
  .use("*", exigirMesmaOrigem)

  .get("/eu", equipe, (c) => {
    const { email: e, papel } = c.get("usuarioAdmin");
    return c.json({ email: e, papel });
  })

  // ------------------------------------------------ pedidos (dono e cozinha)
  .get("/pedidos", equipe, async (c) => {
    const filtro = c.req.query("filtro") === "todos" ? "todos" : "abertos";
    return c.json(await admin.listarPedidos(criarDb(c.env.DB), filtro));
  })
  .patch("/pedidos/:id/status", equipe, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, statusPedidoSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () =>
      admin.mudarStatus(criarDb(c.env.DB), email(c), id, dados.de, dados.para),
    );
  })

  .post("/pedidos/:id/impressao", equipe, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, impressaoSchema);
    if (dados instanceof Response) return dados;
    if (dados.reimpressao) {
      // Reimpressão manual: limite por usuário (ninguém enche a auditoria nem a impressora).
      const { success } = await c.env.LIMITE_PEDIDOS.limit({ key: `reimpressao:${email(c)}` });
      if (!success) {
        return c.json(
          { erro: "muitas_reimpressoes", mensagem: "Espere um minuto para reimprimir de novo." },
          429,
        );
      }
    }
    return responder(c, async () => ({
      imprimir: await admin.registrarImpressao(criarDb(c.env.DB), email(c), id, dados.reimpressao),
    }));
  })

  // ------------------------------------------------ catálogo (só o dono daqui para baixo)
  .get("/catalogo", dono, async (c) => c.json(await admin.carregarCatalogo(criarDb(c.env.DB))))

  .post("/produtos", dono, async (c) => {
    const dados = await ler(c, produtoAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.criarProduto(criarDb(c.env.DB), email(c), dados), 201);
  })
  .patch("/produtos/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, produtoAdminParcialSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.atualizarProduto(criarDb(c.env.DB), email(c), id, dados));
  })
  .delete("/produtos/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    return responder(c, () => admin.excluirProduto(criarDb(c.env.DB), email(c), id));
  })

  .post("/categorias", dono, async (c) => {
    const dados = await ler(c, categoriaAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.criarCategoria(criarDb(c.env.DB), email(c), dados), 201);
  })
  .patch("/categorias/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, categoriaAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.atualizarCategoria(criarDb(c.env.DB), email(c), id, dados));
  })

  .patch("/opcoes/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, opcaoAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.atualizarOpcao(criarDb(c.env.DB), email(c), id, dados));
  })

  .post("/zonas", dono, async (c) => {
    const dados = await ler(c, zonaAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.salvarZona(criarDb(c.env.DB), email(c), null, dados), 201);
  })
  .patch("/zonas/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, zonaAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.salvarZona(criarDb(c.env.DB), email(c), id, dados));
  })
  .delete("/zonas/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    return responder(c, () => admin.excluirZona(criarDb(c.env.DB), email(c), id));
  })

  .put("/config", dono, async (c) => {
    const dados = await ler(c, configAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.salvarConfig(criarDb(c.env.DB), email(c), dados));
  })

  .post("/reels", dono, async (c) => {
    const dados = await ler(c, reelAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.criarReel(criarDb(c.env.DB), email(c), dados), 201);
  })
  .patch("/reels/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, reelAdminParcialSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.atualizarReel(criarDb(c.env.DB), email(c), id, dados));
  })
  .delete("/reels/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    return responder(c, async () => {
      const arquivos = await admin.excluirReel(criarDb(c.env.DB), email(c), id);
      // Limpa os arquivos do R2 sem segurar a resposta.
      c.executionCtx.waitUntil(
        c.env.MIDIA.delete(arquivos.map((caminho) => caminho.slice("/media/".length))),
      );
    });
  })

  .post("/mesas", dono, async (c) => {
    const dados = await ler(c, mesaAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.criarMesa(criarDb(c.env.DB), email(c), dados.numero), 201);
  })
  .patch("/mesas/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, mesaAtualizarSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.atualizarMesa(criarDb(c.env.DB), email(c), id, dados));
  })
  .delete("/mesas/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    return responder(c, () => admin.excluirMesa(criarDb(c.env.DB), email(c), id));
  })

  .get("/usuarios", dono, async (c) => c.json(await admin.listarUsuarios(criarDb(c.env.DB))))
  .post("/usuarios", dono, async (c) => {
    const dados = await ler(c, usuarioAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.salvarUsuario(criarDb(c.env.DB), email(c), null, dados), 201);
  })
  .patch("/usuarios/:id", dono, async (c) => {
    const id = idDaRota(c);
    if (id === null) return naoEncontrado(c);
    const dados = await ler(c, usuarioAdminSchema);
    if (dados instanceof Response) return dados;
    return responder(c, () => admin.salvarUsuario(criarDb(c.env.DB), email(c), id, dados));
  })

  // ------------------------------------------------ upload para o R2
  .post(
    "/midia",
    dono,
    bodyLimit({
      maxSize: MAIOR_ARQUIVO,
      onError: (c) => c.json({ erro: "arquivo_grande", mensagem: "Arquivo grande demais." }, 413),
    }),
    async (c) => {
      const tipo = (c.req.header("Content-Type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (!ehTipoAceito(tipo)) {
        return c.json(
          {
            erro: "tipo_nao_aceito",
            mensagem: "Envie foto (WEBP, JPG, PNG), vídeo (MP4, WEBM) ou legenda (VTT).",
          },
          415,
        );
      }
      const { maximo } = MIDIA_ACEITA[tipo];
      // Recusa antes de ler o corpo inteiro na memória quando o tamanho declarado já passa.
      if (Number(c.req.header("Content-Length") ?? 0) > maximo) {
        return c.json(
          { erro: "arquivo_grande", mensagem: "Arquivo grande demais para esse tipo." },
          413,
        );
      }
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > maximo) {
        return c.json(
          {
            erro: "arquivo_grande",
            mensagem: `O limite para esse tipo é ${String(Math.round(maximo / 1024 / 1024) || 1)} MB.`,
          },
          413,
        );
      }
      if (!conteudoConfere(tipo, bytes)) {
        return c.json(
          { erro: "arquivo_invalido", mensagem: "O arquivo não é do tipo informado." },
          422,
        );
      }
      const chave = novaChave(tipo);
      await c.env.MIDIA.put(chave, bytes, {
        httpMetadata: { contentType: tipo === "text/vtt" ? "text/vtt; charset=utf-8" : tipo },
      });
      return c.json({ caminho: `/media/${chave}` }, 201);
    },
  );
