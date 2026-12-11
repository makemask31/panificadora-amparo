import { and, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "../db/cliente";
import { pedidoItens, pedidos } from "../db/schema";

/** Prazo de retenção dos dados pessoais do pedido (nome, telefone, endereço, recados). */
export const DIAS_RETENCAO = 90;
const LOTE = 500;
const LOTES_MAXIMOS = 40;

/**
 * LGPD: apaga os dados pessoais de pedidos com mais de DIAS_RETENCAO dias.
 * Ficam só os itens e valores (úteis para relatório), sem ninguém identificável.
 * Roda todo dia pelo cron do Worker, em lotes (o D1 limita o tempo de cada comando).
 * Devolve quantos pedidos foram anonimizados.
 */
export async function anonimizarPedidosAntigos(
  db: Db,
  agora: Date = new Date(),
  dias: number = DIAS_RETENCAO,
): Promise<number> {
  const limite = new Date(agora.getTime() - dias * 86_400_000).toISOString();
  const agoraIso = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;
  let total = 0;

  for (let lote = 0; lote < LOTES_MAXIMOS; lote++) {
    // Usa o índice parcial pedidos_anonimizar_ix: só lê quem ainda tem dados pessoais.
    const ids = (
      await db
        .select({ id: pedidos.id })
        .from(pedidos)
        .where(and(isNull(pedidos.anonimizadoEm), lt(pedidos.criadoEm, limite)))
        .limit(LOTE)
    ).map((linha) => linha.id);
    if (ids.length === 0) break;

    await db.batch([
      db.update(pedidoItens).set({ observacao: null }).where(inArray(pedidoItens.pedidoId, ids)),
      db
        .update(pedidos)
        .set({
          clienteNome: null,
          clienteTelefone: null,
          endereco: null,
          referencia: null,
          observacoes: null,
          dataDesejada: null,
          anonimizadoEm: agoraIso,
          // Preenchido aqui para o gatilho de atualizado_em não reescrever cada linha.
          atualizadoEm: agoraIso,
        })
        .where(inArray(pedidos.id, ids)),
    ]);
    total += ids.length;
    if (ids.length < LOTE) break;
  }
  return total;
}
