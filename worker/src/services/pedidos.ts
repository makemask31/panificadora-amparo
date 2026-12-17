import {
  LIMITES_PEDIDO,
  formatarPreco,
  limparTexto,
  normalizarTelefone,
  precoComOpcoes,
  validarEscolhas,
  type PedidoEntrada,
  type PedidoResposta,
  type Produto,
} from "@amparo/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db/cliente";
import { clientes, mesas, pedidoItens, pedidos } from "../db/schema";
import { carregarCardapio } from "./cardapio";

/** Erro que pode ser mostrado ao cliente (nada interno vaza). */
export class ErroPedido extends Error {
  constructor(
    readonly codigo: string,
    readonly mensagemCliente: string,
  ) {
    super(codigo);
    this.name = "ErroPedido";
  }
}

// 32 símbolos sem I, O, 0 e 1 (fáceis de confundir ao ler a comanda em voz alta).
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function gerarCodigo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALFABETO[b & 31]).join("");
}

/**
 * Mensagem original do D1 (a causa mais funda). A mensagem do Drizzle por cima dela inclui
 * os parâmetros da query, ou seja, texto digitado pelo cliente: nunca é usada nem registrada.
 */
function mensagemDoBanco(erro: unknown): string {
  let atual: unknown = erro;
  while (atual instanceof Error && atual.cause instanceof Error) atual = atual.cause;
  return atual instanceof Error ? atual.message : "";
}

/** Teto dos valores (o mesmo dos CHECKs do banco): acima disso é recusado com mensagem clara. */
const VALOR_MAXIMO = 1_000_000;

async function resumoExistente(db: Db, chave: string): Promise<PedidoResposta | null> {
  const linha = await db
    .select({
      codigo: pedidos.codigo,
      tipo: pedidos.tipo,
      mesaNumero: mesas.numero,
      subtotalCentavos: pedidos.subtotalCentavos,
      taxaEntregaCentavos: pedidos.taxaEntregaCentavos,
      totalCentavos: pedidos.totalCentavos,
    })
    .from(pedidos)
    .leftJoin(mesas, eq(mesas.id, pedidos.mesaId))
    .where(eq(pedidos.chaveIdempotencia, chave))
    .get();
  return linha ? { ...linha, mesaNumero: linha.mesaNumero ?? null } : null;
}

interface ItemCalculado {
  produto: Produto;
  opcaoIds: number[];
  opcoesTexto: { grupo: string; nome: string }[];
  observacao: string | null;
  quantidade: number;
  precoUnitario: number | null;
  total: number | null;
}

/**
 * Cria o pedido. O servidor é quem manda:
 * - relê produtos, opções e preços do banco (o celular não manda preço);
 * - recusa produto pausado/excluído, opção inválida ou faltando, mesa inativa, bairro fora da área;
 * - grava pedido + itens numa única operação atômica (batch do D1);
 * - a mesma chave de idempotência devolve o mesmo pedido (toque duplo não duplica).
 */
export async function criarPedido(
  db: Db,
  entrada: PedidoEntrada,
  clienteId: number | null = null,
): Promise<{ resposta: PedidoResposta; novo: boolean }> {
  const repetido = await resumoExistente(db, entrada.chaveIdempotencia);
  if (repetido) return { resposta: repetido, novo: false };

  const cardapio = await carregarCardapio(db, { turnstileSiteKey: null, loginGoogle: false });
  const produtos = new Map(cardapio.categorias.flatMap((c) => c.produtos.map((p) => [p.id, p])));

  const itens: ItemCalculado[] = entrada.itens.map((item) => {
    const produto = produtos.get(item.produtoId);
    if (!produto) {
      throw new ErroPedido(
        "produto_indisponivel",
        "Um item da sacola não está mais disponível. Confira a sacola e tente de novo.",
      );
    }
    if (!validarEscolhas(produto, item.opcaoIds).ok) {
      throw new ErroPedido(
        "opcoes_invalidas",
        `Confira as opções de "${produto.nome}" e tente de novo.`,
      );
    }
    const precoUnitario = precoComOpcoes(produto, item.opcaoIds);
    return {
      produto,
      opcaoIds: item.opcaoIds,
      opcoesTexto: produto.grupos.flatMap((g) =>
        g.opcoes
          .filter((o) => item.opcaoIds.includes(o.id))
          .map((o) => ({ grupo: g.nome, nome: o.nome })),
      ),
      observacao: limparTexto(item.observacao, LIMITES_PEDIDO.observacaoItem) || null,
      quantidade: item.quantidade,
      precoUnitario,
      total: precoUnitario === null ? null : precoUnitario * item.quantidade,
    };
  });

  let mesaId: number | null = null;
  let mesaNumero: number | null = null;
  if (entrada.tipo === "mesa") {
    const mesa = await db
      .select({ id: mesas.id, numero: mesas.numero })
      .from(mesas)
      .where(and(eq(mesas.token, entrada.mesaToken ?? ""), eq(mesas.ativa, true)))
      .get();
    if (!mesa) {
      throw new ErroPedido("mesa_invalida", "Esta mesa não está ativa. Chame um atendente.");
    }
    mesaId = mesa.id;
    mesaNumero = mesa.numero;
  }

  let zonaId: number | null = null;
  let taxa = 0;
  if (entrada.tipo === "entrega") {
    const zona = cardapio.zonasEntrega.find((z) => z.id === entrada.zonaId);
    if (!zona) throw new ErroPedido("zona_invalida", "Ainda não entregamos nesse bairro.");
    zonaId = zona.id;
    taxa = zona.taxaCentavos;
  }

  const subtotal = itens.some((i) => i.total === null)
    ? null
    : itens.reduce((soma, i) => soma + (i.total ?? 0), 0);
  const minimo = cardapio.loja.pedidoMinimoCentavos;
  if (entrada.tipo === "entrega" && subtotal !== null && minimo !== null && subtotal < minimo) {
    throw new ErroPedido(
      "pedido_minimo",
      `O pedido mínimo para entrega é ${formatarPreco(minimo)}.`,
    );
  }
  if (
    (subtotal !== null && subtotal > VALOR_MAXIMO) ||
    itens.some((i) => i.precoUnitario !== null && i.precoUnitario > VALOR_MAXIMO)
  ) {
    throw new ErroPedido(
      "pedido_grande",
      "Este pedido passou do limite do cardápio online. Fale com a padaria para encomendar.",
    );
  }
  const total = subtotal === null ? null : subtotal + taxa;
  const ehMesa = entrada.tipo === "mesa";
  const dados = {
    nome: limparTexto(entrada.nome, LIMITES_PEDIDO.nome) || null,
    telefone: ehMesa ? null : normalizarTelefone(entrada.telefone),
    endereco:
      entrada.tipo === "entrega" ? limparTexto(entrada.endereco, LIMITES_PEDIDO.endereco) : null,
    referencia:
      entrada.tipo === "entrega"
        ? limparTexto(entrada.referencia, LIMITES_PEDIDO.referencia) || null
        : null,
    quando: limparTexto(entrada.quando, LIMITES_PEDIDO.quando) || null,
  };

  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const codigo = gerarCodigo();
    const idDoPedido = sql<number>`(select id from pedidos where codigo = ${codigo})`;
    try {
      await db.batch([
        db.insert(pedidos).values({
          codigo,
          chaveIdempotencia: entrada.chaveIdempotencia,
          tipo: entrada.tipo,
          mesaId,
          clienteId,
          clienteNome: dados.nome,
          clienteTelefone: dados.telefone,
          endereco: dados.endereco,
          referencia: dados.referencia,
          zonaId,
          dataDesejada: dados.quando,
          subtotalCentavos: subtotal,
          taxaEntregaCentavos: taxa,
          totalCentavos: total,
        }),
        // Um INSERT por item: o D1 limita a ~100 parâmetros por comando.
        ...itens.map((item) =>
          db.insert(pedidoItens).values({
            pedidoId: idDoPedido,
            produtoId: item.produto.id,
            nomeProduto: item.produto.nome,
            precoUnitarioCentavos: item.precoUnitario,
            quantidade: item.quantidade,
            opcoesJson: JSON.stringify(item.opcoesTexto),
            observacao: item.observacao,
            totalCentavos: item.total,
          }),
        ),
        // Conta do cliente: o 1º pedido completa nome e telefone que ainda estavam vazios.
        ...(clienteId === null
          ? []
          : [
              db
                .update(clientes)
                .set({
                  nome: sql`coalesce(${clientes.nome}, ${dados.nome})`,
                  telefone: sql`coalesce(${clientes.telefone}, ${dados.telefone})`,
                })
                .where(eq(clientes.id, clienteId)),
            ]),
      ]);
      return {
        resposta: {
          codigo,
          tipo: entrada.tipo,
          mesaNumero,
          subtotalCentavos: subtotal,
          taxaEntregaCentavos: taxa,
          totalCentavos: total,
        },
        novo: true,
      };
    } catch (erro) {
      // Dois envios simultâneos com a mesma chave: devolve o que ganhou a corrida.
      const existente = await resumoExistente(db, entrada.chaveIdempotencia);
      if (existente) return { resposta: existente, novo: false };
      // Código repetido (raríssimo): sorteia outro.
      if (mensagemDoBanco(erro).includes("UNIQUE constraint failed: pedidos.codigo")) continue;
      // Erro genérico, sem a mensagem original (que carrega dados do cliente).
      throw new Error("falha_ao_gravar_pedido");
    }
  }
  throw new Error("Não foi possível gerar um código de pedido único");
}

/** Número da mesa a partir do token do QR Code (só mesas ativas). */
export async function buscarMesa(db: Db, token: string): Promise<{ numero: number } | null> {
  const mesa = await db
    .select({ numero: mesas.numero })
    .from(mesas)
    .where(and(eq(mesas.token, token), eq(mesas.ativa, true)))
    .get();
  return mesa ?? null;
}
