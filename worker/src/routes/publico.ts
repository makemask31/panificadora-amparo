import {
  ACAO_TURNSTILE,
  TOKEN_MESA,
  normalizarTelefone,
  pedidoEntradaSchema,
} from "@amparo/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { criarDb } from "../db/cliente";
import { ehHostLocal } from "../middleware/acesso";
import { idDoCliente } from "../middleware/cliente";
import { carregarCardapio } from "../services/cardapio";
import { configGoogle } from "../services/google";
import { ErroPedido, buscarMesa, criarPedido } from "../services/pedidos";
import { verificarTurnstile } from "../services/turnstile";
import type { AppEnv } from "../tipos";

const TAMANHO_MAXIMO_PEDIDO = 16 * 1024;

/** IPv4 inteiro; IPv6 pelo prefixo /64 (um único cliente costuma ter o /64 inteiro). */
export function chaveDeRede(ip: string | null): string {
  if (!ip) return "sem-ip";
  if (!ip.includes(":")) return ip;
  const [esquerda = "", direita = ""] = ip.split("::");
  const inicio = esquerda ? esquerda.split(":") : [];
  const fim = direita ? direita.split(":") : [];
  const zeros = Array.from({ length: Math.max(0, 8 - inicio.length - fim.length) }, () => "0");
  return `${[...inicio, ...zeros, ...fim].slice(0, 4).join(":").toLowerCase()}::/64`;
}

export const rotasPublicas = new Hono<AppEnv>()
  .get("/saude", (c) => c.json({ ok: true }))

  .get("/cardapio", async (c) => {
    const chave = c.env.TURNSTILE_SITE_KEY.trim();
    const cardapio = await carregarCardapio(criarDb(c.env.DB), {
      turnstileSiteKey: /^[0-9A-Za-z_-]{10,100}$/.test(chave) ? chave : null,
      loginGoogle: configGoogle(c.env) !== null,
    });
    c.header("Cache-Control", "public, max-age=30");
    return c.json(cardapio);
  })

  .get("/mesas/:token", async (c) => {
    c.header("Cache-Control", "no-store");
    const token = c.req.param("token");
    const mesa = TOKEN_MESA.test(token) ? await buscarMesa(criarDb(c.env.DB), token) : null;
    return mesa ? c.json(mesa) : c.json({ erro: "mesa_nao_encontrada" }, 404);
  })

  .post(
    "/pedidos",
    // 1. Corpo pequeno: pedido de verdade tem poucos KB.
    bodyLimit({
      maxSize: TAMANHO_MAXIMO_PEDIDO,
      onError: (c) => c.json({ erro: "pedido_grande_demais" }, 413),
    }),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const url = new URL(c.req.url);

      // 2. Só JSON e só do próprio site (navegador de outro site não consegue nem tentar).
      if (!(c.req.header("Content-Type") ?? "").startsWith("application/json")) {
        return c.json({ erro: "formato_invalido" }, 415);
      }
      if (c.req.header("Origin") !== url.origin) {
        return c.json({ erro: "origem_nao_permitida" }, 403);
      }

      // 3. Formato e regras básicas (o mesmo schema que o celular usa).
      let bruto: unknown;
      try {
        bruto = await c.req.json();
      } catch {
        return c.json({ erro: "json_invalido" }, 400);
      }
      const leitura = pedidoEntradaSchema.safeParse(bruto);
      if (!leitura.success) {
        const primeira = leitura.error.issues[0];
        return c.json(
          {
            erro: "pedido_invalido",
            mensagem:
              primeira?.code === "custom" ? primeira.message : "Confira os dados do pedido.",
          },
          400,
        );
      }
      const pedido = leitura.data;

      // 4. Limites (o IP vem da Cloudflare; o cliente não consegue trocar).
      // Na loja todo mundo sai pelo mesmo IP do Wi-Fi: pedido de mesa conta por mesa.
      // Fora dela, conta por rede (IPv6 agrupado por /64) e também por telefone.
      const ip = c.req.header("CF-Connecting-IP") ?? null;
      const chaves =
        pedido.tipo === "mesa"
          ? [`mesa:${pedido.mesaToken ?? ""}`]
          : [`rede:${chaveDeRede(ip)}`, `tel:${normalizarTelefone(pedido.telefone) ?? ""}`];
      for (const key of chaves) {
        const { success } = await c.env.LIMITE_PEDIDOS.limit({ key });
        if (!success) {
          c.header("Retry-After", "60");
          return c.json(
            { erro: "muitos_pedidos", mensagem: "Muitos envios seguidos. Espere um minuto." },
            429,
          );
        }
      }

      // 5. Anti-robô (Turnstile). Sem chave secreta, só em desenvolvimento local (falha fechada).
      const segredo = c.env.TURNSTILE_SECRET?.trim() ?? "";
      if (segredo) {
        const valido = await verificarTurnstile(pedido.turnstileToken, segredo, ip, {
          hostname: url.hostname,
          action: ACAO_TURNSTILE,
        });
        if (!valido) {
          return c.json(
            {
              erro: "verificacao_falhou",
              mensagem: "Não conseguimos confirmar o envio. Tente de novo.",
            },
            403,
          );
        }
      } else if (!(c.env.AMBIENTE === "desenvolvimento" && ehHostLocal(url))) {
        return c.json(
          { erro: "pedidos_indisponiveis", mensagem: "Pedidos online ainda não estão ativos." },
          503,
        );
      }

      // 6. Pedido de fato (preço sempre recalculado no servidor). Logado: fica na conta do cliente.
      try {
        const clienteId = await idDoCliente(c);
        const { resposta, novo } = await criarPedido(criarDb(c.env.DB), pedido, clienteId);
        return c.json(resposta, novo ? 201 : 200);
      } catch (erro) {
        if (erro instanceof ErroPedido) {
          return c.json({ erro: erro.codigo, mensagem: erro.mensagemCliente }, 422);
        }
        throw erro;
      }
    },
  );
