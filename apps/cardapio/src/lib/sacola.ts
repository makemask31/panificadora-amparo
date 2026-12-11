import {
  LIMITES_PEDIDO,
  limparTexto,
  precoComOpcoes,
  validarEscolhas,
  type Produto,
} from "@amparo/shared";
import { z } from "zod";

// As regras de preço e de opções moram no pacote compartilhado: o servidor usa as mesmas.
export { limparTexto, precoComOpcoes, validarEscolhas };

/**
 * Sacola do cliente. Guarda só ids, quantidades e observações; preços e nomes
 * são sempre recalculados a partir do cardápio atual (nunca confiamos no que ficou salvo).
 */
export const QUANTIDADE_MAXIMA = LIMITES_PEDIDO.quantidadeItem;
export const ITENS_MAXIMOS = LIMITES_PEDIDO.itens;
export const OBSERVACAO_MAXIMA = LIMITES_PEDIDO.observacaoItem;

export interface ItemSacola {
  chave: string;
  produtoId: number;
  opcaoIds: number[];
  observacao: string;
  quantidade: number;
}

export type AcaoSacola =
  | {
      tipo: "adicionar";
      produtoId: number;
      opcaoIds: number[];
      observacao: string;
      quantidade: number;
    }
  | { tipo: "alterar"; chave: string; delta: 1 | -1 }
  | { tipo: "limpar" };

export function chaveDoItem(produtoId: number, opcaoIds: number[], observacao: string): string {
  const ids = [...opcaoIds].sort((a, b) => a - b).join(",");
  return `${produtoId}|${ids}|${observacao}`;
}

const limitar = (n: number) => Math.min(QUANTIDADE_MAXIMA, Math.max(1, Math.trunc(n)));

export function reduzirSacola(itens: ItemSacola[], acao: AcaoSacola): ItemSacola[] {
  switch (acao.tipo) {
    case "adicionar": {
      const observacao = limparTexto(acao.observacao, OBSERVACAO_MAXIMA);
      const chave = chaveDoItem(acao.produtoId, acao.opcaoIds, observacao);
      const existente = itens.find((item) => item.chave === chave);
      if (existente) {
        return itens.map((item) =>
          item.chave === chave
            ? { ...item, quantidade: limitar(item.quantidade + acao.quantidade) }
            : item,
        );
      }
      if (itens.length >= ITENS_MAXIMOS) return itens;
      return [
        ...itens,
        {
          chave,
          produtoId: acao.produtoId,
          opcaoIds: [...acao.opcaoIds].sort((a, b) => a - b),
          observacao,
          quantidade: limitar(acao.quantidade),
        },
      ];
    }
    case "alterar":
      return itens.flatMap((item) => {
        if (item.chave !== acao.chave) return [item];
        const quantidade = item.quantidade + acao.delta;
        if (quantidade < 1) return [];
        return [{ ...item, quantidade: limitar(quantidade) }];
      });
    case "limpar":
      return [];
  }
}

/** Diz por que a sacola recusaria a adição (para avisar o cliente em vez de falhar calado). */
export function motivoRecusa(
  itens: ItemSacola[],
  acao: { produtoId: number; opcaoIds: number[]; observacao: string; quantidade: number },
): string | null {
  const observacao = limparTexto(acao.observacao, OBSERVACAO_MAXIMA);
  const existente = itens.find(
    (item) => item.chave === chaveDoItem(acao.produtoId, acao.opcaoIds, observacao),
  );
  if (existente) {
    return existente.quantidade + acao.quantidade > QUANTIDADE_MAXIMA
      ? `Máximo de ${String(QUANTIDADE_MAXIMA)} unidades por item. Já tem ${String(existente.quantidade)} na sacola.`
      : null;
  }
  return itens.length >= ITENS_MAXIMOS
    ? `A sacola chegou ao limite de ${String(ITENS_MAXIMOS)} itens diferentes.`
    : null;
}

export interface LinhaSacola {
  item: ItemSacola;
  produto: Produto;
  opcoes: { grupo: string; nome: string }[];
  precoUnitario: number | null;
  total: number | null;
}

/** Junta a sacola com o cardápio atual. Item de produto que saiu do cardápio é descartado. */
export function montarLinhas(itens: ItemSacola[], produtos: Map<number, Produto>): LinhaSacola[] {
  return itens.flatMap((item) => {
    const produto = produtos.get(item.produtoId);
    if (!produto) return [];
    const idsValidos = new Set(produto.grupos.flatMap((g) => g.opcoes.map((o) => o.id)));
    if (!item.opcaoIds.every((id) => idsValidos.has(id))) return [];
    if (!validarEscolhas(produto, item.opcaoIds).ok) return [];
    const opcoes = produto.grupos.flatMap((grupo) =>
      grupo.opcoes
        .filter((opcao) => item.opcaoIds.includes(opcao.id))
        .map((opcao) => ({ grupo: grupo.nome, nome: opcao.nome })),
    );
    const precoUnitario = precoComOpcoes(produto, item.opcaoIds);
    return [
      {
        item,
        produto,
        opcoes,
        precoUnitario,
        total: precoUnitario === null ? null : precoUnitario * item.quantidade,
      },
    ];
  });
}

/** Total só existe se todos os itens têm preço; senão fica "a confirmar". */
export function resumir(linhas: LinhaSacola[]): { quantidade: number; total: number | null } {
  let quantidade = 0;
  let total: number | null = 0;
  for (const linha of linhas) {
    quantidade += linha.item.quantidade;
    total = total === null || linha.total === null ? null : total + linha.total;
  }
  return { quantidade, total };
}

const CHAVE_ARMAZENAMENTO = "amparo:sacola:v1";

const itensSalvosSchema = z
  .array(
    z.object({
      produtoId: z.number().int().positive(),
      opcaoIds: z.array(z.number().int().positive()).max(40),
      observacao: z.string().max(OBSERVACAO_MAXIMA),
      quantidade: z.number().int().min(1).max(QUANTIDADE_MAXIMA),
    }),
  )
  .max(ITENS_MAXIMOS);

export function carregarSacolaSalva(): ItemSacola[] {
  try {
    const bruto = sessionStorage.getItem(CHAVE_ARMAZENAMENTO);
    if (!bruto) return [];
    const resultado = itensSalvosSchema.safeParse(JSON.parse(bruto));
    if (!resultado.success) return [];
    return resultado.data.reduce<ItemSacola[]>(
      (sacola, item) => reduzirSacola(sacola, { tipo: "adicionar", ...item }),
      [],
    );
  } catch {
    return [];
  }
}

export function salvarSacola(itens: ItemSacola[]): void {
  try {
    const dados = itens.map(({ produtoId, opcaoIds, observacao, quantidade }) => ({
      produtoId,
      opcaoIds,
      observacao,
      quantidade,
    }));
    sessionStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(dados));
  } catch {
    // Navegação privada ou armazenamento cheio: a sacola só não sobrevive ao recarregar.
  }
}
