import { z } from "zod";
import type { Produto } from "./cardapio";

/**
 * Regras do pedido usadas igualzinho no celular (para avisar o cliente) e no servidor
 * (que é quem decide: o preço e as opções são sempre conferidos de novo na API).
 */
export const LIMITES_PEDIDO = {
  nome: 60,
  telefone: 20,
  endereco: 120,
  referencia: 80,
  quando: 40,
  observacaoItem: 140,
  quantidadeItem: 20,
  itens: 30,
  opcoesPorItem: 20,
} as const;

/** Preço de uma unidade com os acréscimos das opções. `null` = sob consulta. */
export function precoComOpcoes(produto: Produto, opcaoIds: readonly number[]): number | null {
  if (produto.precoCentavos === null) return null;
  let total = produto.precoCentavos;
  for (const grupo of produto.grupos) {
    for (const opcao of grupo.opcoes) {
      if (opcaoIds.includes(opcao.id)) total += opcao.acrescimoCentavos;
    }
  }
  return total;
}

export type Validacao =
  | { ok: true }
  | { ok: false; grupoId: number | null; motivo: "minimo" | "maximo" | "opcao_invalida" };

/** Confere as escolhas contra os grupos do produto: ids válidos, mínimo e máximo por grupo. */
export function validarEscolhas(produto: Produto, opcaoIds: readonly number[]): Validacao {
  const idsDoProduto = new Set(produto.grupos.flatMap((g) => g.opcoes.map((o) => o.id)));
  if (new Set(opcaoIds).size !== opcaoIds.length || !opcaoIds.every((id) => idsDoProduto.has(id))) {
    return { ok: false, grupoId: null, motivo: "opcao_invalida" };
  }
  for (const grupo of produto.grupos) {
    const escolhidas = grupo.opcoes.filter((opcao) => opcaoIds.includes(opcao.id)).length;
    if (escolhidas < grupo.minEscolhas) return { ok: false, grupoId: grupo.id, motivo: "minimo" };
    if (escolhidas > grupo.maxEscolhas) return { ok: false, grupoId: grupo.id, motivo: "maximo" };
  }
  return { ok: true };
}

/** Telefone brasileiro: DDD + número (10 ou 11 dígitos), com ou sem o 55. Devolve "55..." ou null. */
export function normalizarTelefone(texto: string): string | null {
  let digitos = texto.replace(/\D/g, "");
  if (digitos.length === 12 || digitos.length === 13) {
    if (!digitos.startsWith("55")) return null;
    digitos = digitos.slice(2);
  }
  if (digitos.length !== 10 && digitos.length !== 11) return null;
  if (digitos.startsWith("0")) return null;
  return `55${digitos}`;
}

/** Junta espaços e quebras de linha (ninguém injeta linhas falsas na comanda) e corta no limite. */
export function limparTexto(texto: string, maximo: number): string {
  return texto.replace(/\s+/g, " ").trim().slice(0, maximo);
}

const id = z.number().int().positive();

export const itemPedidoEntradaSchema = z.strictObject({
  produtoId: id,
  opcaoIds: z.array(id).max(LIMITES_PEDIDO.opcoesPorItem),
  observacao: z.string().max(LIMITES_PEDIDO.observacaoItem),
  quantidade: z.number().int().min(1).max(LIMITES_PEDIDO.quantidadeItem),
});

export const TOKEN_MESA = /^[0-9a-f]{32}$/;

/** Ação do widget do Turnstile no envio do pedido (conferida no servidor). */
export const ACAO_TURNSTILE = "pedido";

/**
 * O que o celular manda. Repare que não existe campo de preço: o total é sempre calculado no servidor.
 * `strictObject` recusa qualquer campo a mais.
 */
export const pedidoEntradaSchema = z
  .strictObject({
    chaveIdempotencia: z.uuidv4(),
    tipo: z.enum(["mesa", "retirada", "entrega"]),
    mesaToken: z.string().regex(TOKEN_MESA).optional(),
    nome: z.string().max(LIMITES_PEDIDO.nome),
    telefone: z.string().max(LIMITES_PEDIDO.telefone),
    zonaId: id.optional(),
    endereco: z.string().max(LIMITES_PEDIDO.endereco),
    referencia: z.string().max(LIMITES_PEDIDO.referencia),
    quando: z.string().max(LIMITES_PEDIDO.quando),
    itens: z.array(itemPedidoEntradaSchema).min(1).max(LIMITES_PEDIDO.itens),
    turnstileToken: z.string().max(2048),
  })
  .superRefine((pedido, ctx) => {
    const exigir = (ok: boolean, campo: string, mensagem: string) => {
      if (!ok) ctx.addIssue({ code: "custom", path: [campo], message: mensagem });
    };
    if (pedido.tipo === "mesa") {
      exigir(pedido.mesaToken !== undefined, "mesaToken", "Mesa não identificada.");
      return;
    }
    exigir(limparTexto(pedido.nome, LIMITES_PEDIDO.nome).length >= 2, "nome", "Informe seu nome.");
    exigir(
      normalizarTelefone(pedido.telefone) !== null,
      "telefone",
      "Informe um telefone com DDD.",
    );
    if (pedido.tipo === "entrega") {
      exigir(pedido.zonaId !== undefined, "zonaId", "Escolha o bairro.");
      exigir(
        limparTexto(pedido.endereco, LIMITES_PEDIDO.endereco).length >= 5,
        "endereco",
        "Informe o endereço de entrega.",
      );
    }
  });

export type PedidoEntrada = z.infer<typeof pedidoEntradaSchema>;
export type ItemPedidoEntrada = z.infer<typeof itemPedidoEntradaSchema>;

export const CODIGO_PEDIDO = /^[A-HJ-NP-Z2-9]{6}$/;

export const pedidoRespostaSchema = z.object({
  codigo: z.string().regex(CODIGO_PEDIDO),
  tipo: z.enum(["mesa", "retirada", "entrega"]),
  mesaNumero: z.number().int().positive().nullable(),
  subtotalCentavos: z.number().int().min(0).nullable(),
  taxaEntregaCentavos: z.number().int().min(0),
  totalCentavos: z.number().int().min(0).nullable(),
});

export type PedidoResposta = z.infer<typeof pedidoRespostaSchema>;

export const mesaRespostaSchema = z.object({ numero: z.number().int().positive() });

export const erroApiSchema = z.object({ erro: z.string(), mensagem: z.string().optional() });
