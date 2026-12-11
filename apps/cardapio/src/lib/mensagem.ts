import {
  LIMITES_PEDIDO,
  WHATSAPP,
  formatarPreco,
  limparTexto,
  pedidoEntradaSchema,
  type PedidoEntrada,
  type PedidoResposta,
} from "@amparo/shared";
import type { LinhaSacola } from "./sacola";

export type TipoPedido = PedidoEntrada["tipo"];

/** O que o cliente preenche na finalização. */
export interface DadosPedido {
  nome: string;
  telefone: string;
  tipo: TipoPedido;
  zonaId: number | null;
  endereco: string;
  referencia: string;
  quando: string;
}

export const MENSAGEM_PADEIRO =
  "Olá! Estou vendo o cardápio da Panificadora Amparo e tenho uma dúvida.";

export type CampoComErro = "nome" | "telefone" | "zonaId" | "endereco";
export type ErrosPedido = Partial<Record<CampoComErro, string>>;

/** Monta exatamente o que a API espera (sem preço: quem calcula é o servidor). */
export function montarEntrada(
  linhas: LinhaSacola[],
  dados: DadosPedido,
  extra: { chaveIdempotencia: string; mesaToken: string | null; turnstileToken: string },
): PedidoEntrada {
  const ehMesa = dados.tipo === "mesa";
  return {
    chaveIdempotencia: extra.chaveIdempotencia,
    tipo: dados.tipo,
    ...(ehMesa && extra.mesaToken ? { mesaToken: extra.mesaToken } : {}),
    ...(dados.tipo === "entrega" && dados.zonaId !== null ? { zonaId: dados.zonaId } : {}),
    nome: dados.nome.slice(0, LIMITES_PEDIDO.nome),
    telefone: ehMesa ? "" : dados.telefone.slice(0, LIMITES_PEDIDO.telefone),
    endereco: dados.tipo === "entrega" ? dados.endereco.slice(0, LIMITES_PEDIDO.endereco) : "",
    referencia:
      dados.tipo === "entrega" ? dados.referencia.slice(0, LIMITES_PEDIDO.referencia) : "",
    quando: dados.quando.slice(0, LIMITES_PEDIDO.quando),
    itens: linhas.map((linha) => ({
      produtoId: linha.item.produtoId,
      opcaoIds: linha.item.opcaoIds,
      observacao: linha.item.observacao,
      quantidade: linha.item.quantidade,
    })),
    turnstileToken: extra.turnstileToken,
  };
}

/** Mesmas regras do servidor (schema compartilhado), traduzidas para erro por campo. */
export function validarEntrada(entrada: PedidoEntrada): ErrosPedido {
  const leitura = pedidoEntradaSchema.safeParse(entrada);
  if (leitura.success) return {};
  const erros: ErrosPedido = {};
  for (const problema of leitura.error.issues) {
    const campo = problema.path[0];
    if (
      (campo === "nome" || campo === "telefone" || campo === "zonaId" || campo === "endereco") &&
      !erros[campo]
    ) {
      erros[campo] = problema.message;
    }
  }
  return erros;
}

/** Aviso opcional pelo WhatsApp depois que o pedido já foi gravado no sistema. */
export function montarAvisoWhatsApp(
  linhas: LinhaSacola[],
  dados: DadosPedido,
  pedido: PedidoResposta,
  bairro: string | null,
): string {
  const partes = [
    `Olá! Acabei de fazer o pedido #${pedido.codigo} pelo cardápio digital da Panificadora Amparo.`,
    "",
    "PRODUTOS:",
  ];
  for (const linha of linhas) {
    partes.push(`${String(linha.item.quantidade)}x ${linha.produto.nome}`);
    if (linha.opcoes.length > 0) {
      partes.push(`   ${linha.opcoes.map((o) => `${o.grupo}: ${o.nome}`).join(" · ")}`);
    }
    if (linha.item.observacao) partes.push(`   Obs: ${linha.item.observacao}`);
  }
  partes.push(
    "",
    `TOTAL: ${pedido.totalCentavos === null ? "a confirmar" : formatarPreco(pedido.totalCentavos)}`,
  );
  if (pedido.tipo === "mesa" && pedido.mesaNumero !== null) {
    partes.push(`MESA: ${String(pedido.mesaNumero)}`);
  } else {
    partes.push(`NOME: ${limparTexto(dados.nome, LIMITES_PEDIDO.nome)}`);
    partes.push(`FORMA DE RECEBIMENTO: ${pedido.tipo === "entrega" ? "Entrega" : "Retirada"}`);
    if (pedido.tipo === "entrega") {
      partes.push(`ENDEREÇO: ${limparTexto(dados.endereco, LIMITES_PEDIDO.endereco)}`);
      if (bairro) partes.push(`BAIRRO: ${bairro}`);
      const referencia = limparTexto(dados.referencia, LIMITES_PEDIDO.referencia);
      if (referencia) partes.push(`REFERÊNCIA: ${referencia}`);
    }
  }
  const quando = limparTexto(dados.quando, LIMITES_PEDIDO.quando);
  if (quando) partes.push(`PARA QUANDO: ${quando}`);
  return partes.join("\n");
}

/** Versão que nunca lança: na dúvida, a tela mostra o botão desativado em vez de quebrar. */
export function linkWhatsAppOuNulo(numero: string, texto: string): string | null {
  try {
    return linkWhatsApp(numero, texto);
  } catch {
    return null;
  }
}

/** Link oficial do WhatsApp. Só aceita número no formato validado (nada de número digitado pelo cliente). */
export function linkWhatsApp(numero: string, texto: string): string {
  if (!WHATSAPP.test(numero)) throw new Error("Número de WhatsApp inválido");
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
