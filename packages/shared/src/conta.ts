import { z } from "zod";
import type { StatusPedido } from "./admin";
import { LIMITES_PEDIDO, normalizarTelefone } from "./pedido";

/**
 * Conta do cliente no cardápio (login com Google). Regras usadas no celular e no servidor.
 * LGPD: guarda só o necessário para acompanhar pedidos e não redigitar dados;
 * o cliente vê, corrige e apaga tudo pela própria área.
 */
export const LIMITES_CONTA = {
  enderecos: 5,
  apelido: 30,
  /** Pedidos mostrados em "Meus pedidos". */
  pedidos: 20,
  /** Dias que a sessão fica aberta no aparelho. */
  diasSessao: 30,
} as const;

const telefoneOpcional = z
  .string()
  .max(LIMITES_PEDIDO.telefone)
  .refine((t) => t.trim() === "" || normalizarTelefone(t) !== null, {
    error: "Telefone inválido: use DDD + número.",
  });

export const perfilEntradaSchema = z.strictObject({
  nome: z.string().trim().max(LIMITES_PEDIDO.nome),
  telefone: telefoneOpcional,
});
export type PerfilEntrada = z.infer<typeof perfilEntradaSchema>;

export const enderecoEntradaSchema = z.strictObject({
  apelido: z
    .string()
    .trim()
    .min(1, "Dê um nome ao endereço (ex.: Casa).")
    .max(LIMITES_CONTA.apelido),
  endereco: z.string().trim().min(5, "Informe rua e número.").max(LIMITES_PEDIDO.endereco),
  referencia: z.string().trim().max(LIMITES_PEDIDO.referencia),
  /** Bairro atendido (zona de entrega); `null` quando o bairro ainda não é atendido. */
  zonaId: z.number().int().positive().nullable(),
});
export type EnderecoEntrada = z.infer<typeof enderecoEntradaSchema>;

export interface ClienteConta {
  nome: string | null;
  email: string;
  /** Só dígitos, com 55 (ex.: 5519999990000). */
  telefone: string | null;
}

export interface EnderecoCliente {
  id: number;
  apelido: string;
  endereco: string;
  referencia: string | null;
  zonaId: number | null;
}

export interface Conta {
  cliente: ClienteConta;
  enderecos: EnderecoCliente[];
}

export interface PedidoCliente {
  codigo: string;
  tipo: "mesa" | "retirada" | "entrega";
  status: StatusPedido;
  criadoEm: string;
  totalCentavos: number | null;
  taxaEntregaCentavos: number;
  itens: {
    /** `null` se o produto foi excluído do cardápio depois. */
    produtoId: number | null;
    nome: string;
    quantidade: number;
    opcoes: { grupo: string; nome: string }[];
    observacao: string | null;
  }[];
}

/** Pedido ainda em andamento: a área do cliente atualiza sozinha enquanto houver um. */
export function pedidoEmAndamento(status: StatusPedido): boolean {
  return status === "novo" || status === "preparo" || status === "pronto";
}
