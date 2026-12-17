import {
  erroApiSchema,
  validarEscolhas,
  type Conta,
  type EnderecoEntrada,
  type PedidoCliente,
  type PerfilEntrada,
  type Produto,
  type StatusPedido,
} from "@amparo/shared";
import { QUANTIDADE_MAXIMA } from "./sacola";

/**
 * Área do cliente. A sessão fica num cookie HttpOnly (o JavaScript nem enxerga):
 * nada de dado pessoal guardado no aparelho.
 */
export class ErroConta extends Error {
  constructor(
    readonly status: number,
    readonly mensagemCliente: string,
  ) {
    super(mensagemCliente);
    this.name = "ErroConta";
  }
}

async function chamar(metodo: string, caminho: string, corpo?: unknown, signal?: AbortSignal) {
  let resposta: Response;
  try {
    resposta = await fetch(`/api/conta${caminho}`, {
      method: metodo,
      headers: {
        Accept: "application/json",
        ...(corpo === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: corpo === undefined ? null : JSON.stringify(corpo),
      credentials: "same-origin",
      signal: AbortSignal.any([
        signal ?? new AbortController().signal,
        AbortSignal.timeout(10_000),
      ]),
    });
  } catch {
    throw new ErroConta(0, "Sem conexão. Confira a internet e tente de novo.");
  }
  if (resposta.status === 204) return null;
  const dados: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = erroApiSchema.safeParse(dados);
    throw new ErroConta(
      resposta.status,
      erro.success && erro.data.mensagem
        ? erro.data.mensagem
        : "Não foi possível salvar agora. Tente de novo.",
    );
  }
  return dados;
}

/** Conta de quem está logado; `null` = ninguém logado neste aparelho. */
export async function buscarConta(signal?: AbortSignal): Promise<Conta | null> {
  try {
    return (await chamar("GET", "", undefined, signal)) as Conta;
  } catch (erro) {
    if (erro instanceof ErroConta && erro.status === 401) return null;
    throw erro;
  }
}

export const buscarPedidos = (signal?: AbortSignal) =>
  chamar("GET", "/pedidos", undefined, signal) as Promise<PedidoCliente[]>;
export const salvarPerfil = (perfil: PerfilEntrada) => chamar("PATCH", "", perfil);
export const criarEndereco = (e: EnderecoEntrada) => chamar("POST", "/enderecos", e);
export const editarEndereco = (id: number, e: EnderecoEntrada) =>
  chamar("PATCH", `/enderecos/${String(id)}`, e);
export const excluirEndereco = (id: number) => chamar("DELETE", `/enderecos/${String(id)}`);
export const sair = () => chamar("POST", "/sair");
export const excluirConta = () => chamar("DELETE", "");

/** Telefone guardado (5519999990000) no formato que o cliente digita: (19) 99999-0000. */
export function telefoneLegivel(telefone: string | null): string {
  if (!telefone) return "";
  const n = telefone.replace(/^55/, "");
  const ddd = n.slice(0, 2);
  const resto = n.slice(2);
  const corte = resto.length === 9 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

export const ETAPAS: StatusPedido[] = ["novo", "preparo", "pronto", "entregue"];

/** Status em linguagem do cliente (o "pronto" muda conforme retira ou recebe). */
export function rotuloStatus(status: StatusPedido, tipo: PedidoCliente["tipo"]): string {
  switch (status) {
    case "novo":
      return "Recebido";
    case "preparo":
      return "Em preparo";
    case "pronto":
      return tipo === "retirada"
        ? "Pronto para retirar"
        : tipo === "entrega"
          ? "Pronto para entrega"
          : "Pronto";
    case "entregue":
      return tipo === "retirada" ? "Retirado" : "Entregue";
    case "cancelado":
      return "Cancelado";
  }
}

export interface ItemRepetido {
  produtoId: number;
  opcaoIds: number[];
  observacao: string;
  quantidade: number;
}

/**
 * "Pedir de novo": refaz os itens com o cardápio de hoje. As opções são achadas pelo nome
 * (grupo + opção); produto que saiu do cardápio ou opção que mudou fica de fora e é avisado.
 * Os preços são sempre os atuais (a sacola recalcula).
 */
export function refazerPedido(
  pedido: PedidoCliente,
  produtos: ReadonlyMap<number, Produto>,
): { itens: ItemRepetido[]; faltaram: string[] } {
  const itens: ItemRepetido[] = [];
  const faltaram: string[] = [];
  for (const item of pedido.itens) {
    const produto = item.produtoId === null ? undefined : produtos.get(item.produtoId);
    if (!produto) {
      faltaram.push(item.nome);
      continue;
    }
    const opcaoIds: number[] = [];
    let achouTodas = true;
    for (const escolha of item.opcoes) {
      const opcao = produto.grupos
        .find((g) => g.nome === escolha.grupo)
        ?.opcoes.find((o) => o.nome === escolha.nome);
      if (opcao) opcaoIds.push(opcao.id);
      else achouTodas = false;
    }
    if (!achouTodas || !validarEscolhas(produto, opcaoIds).ok) {
      faltaram.push(item.nome);
      continue;
    }
    itens.push({
      produtoId: produto.id,
      opcaoIds,
      observacao: item.observacao ?? "",
      quantidade: Math.min(QUANTIDADE_MAXIMA, Math.max(1, item.quantidade)),
    });
  }
  return { itens, faltaram };
}
