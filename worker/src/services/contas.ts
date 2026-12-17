import {
  LIMITES_CONTA,
  normalizarTelefone,
  type Conta,
  type EnderecoEntrada,
  type PedidoCliente,
  type PerfilEntrada,
} from "@amparo/shared";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  notExists,
  notInArray,
  sql,
} from "drizzle-orm";
import type { Db } from "../db/cliente";
import {
  clienteEnderecos,
  clientes,
  pedidoItens,
  pedidos,
  sessoesClientes,
  zonasEntrega,
} from "../db/schema";
import { aleatorio, type IdentidadeGoogle } from "./google";

/** Erro com mensagem que pode ir para o cliente. */
export class ErroConta extends Error {
  constructor(
    readonly status: 404 | 409 | 422,
    readonly codigo: string,
    readonly mensagemCliente: string,
  ) {
    super(codigo);
    this.name = "ErroConta";
  }
}

/** Token da sessão: 32 bytes em base64url (43 caracteres). */
export const TOKEN_SESSAO = /^[A-Za-z0-9_-]{43}$/;

export async function hashToken(token: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

const agoraIso = () => new Date().toISOString();

/** Cria (ou atualiza) o cliente pela conta Google. O nome editado pelo cliente é mantido. */
export async function entrarComGoogle(db: Db, google: IdentidadeGoogle): Promise<number> {
  const linha = await db
    .insert(clientes)
    .values({ googleSub: google.sub, email: google.email, nome: google.nome })
    .onConflictDoUpdate({
      target: clientes.googleSub,
      set: {
        email: google.email,
        nome: sql`coalesce(${clientes.nome}, excluded.nome)`,
        ultimoAcessoEm: agoraIso(),
      },
    })
    .returning({ id: clientes.id })
    .get();
  return linha.id;
}

export async function criarSessao(db: Db, clienteId: number): Promise<string> {
  const token = aleatorio(32);
  const expira = new Date(Date.now() + LIMITES_CONTA.diasSessao * 86_400_000).toISOString();
  await db.batch([
    db
      .insert(sessoesClientes)
      .values({ tokenHash: await hashToken(token), clienteId, expiraEm: expira }),
    // No máximo 10 aparelhos por cliente: as sessões mais antigas saem.
    db
      .delete(sessoesClientes)
      .where(
        and(
          eq(sessoesClientes.clienteId, clienteId),
          notInArray(
            sessoesClientes.tokenHash,
            db
              .select({ hash: sessoesClientes.tokenHash })
              .from(sessoesClientes)
              .where(eq(sessoesClientes.clienteId, clienteId))
              .orderBy(desc(sessoesClientes.criadoEm))
              .limit(10),
          ),
        ),
      ),
  ]);
  return token;
}

export async function clienteDaSessao(db: Db, token: string): Promise<number | null> {
  if (!TOKEN_SESSAO.test(token)) return null;
  const linha = await db
    .select({ clienteId: sessoesClientes.clienteId })
    .from(sessoesClientes)
    .where(
      and(
        eq(sessoesClientes.tokenHash, await hashToken(token)),
        gt(sessoesClientes.expiraEm, agoraIso()),
      ),
    )
    .get();
  return linha?.clienteId ?? null;
}

export async function encerrarSessao(db: Db, token: string): Promise<void> {
  if (!TOKEN_SESSAO.test(token)) return;
  await db.delete(sessoesClientes).where(eq(sessoesClientes.tokenHash, await hashToken(token)));
}

/** Rotina diária: sessões vencidas não ficam no banco. */
export async function limparSessoesVencidas(db: Db): Promise<void> {
  await db.delete(sessoesClientes).where(lt(sessoesClientes.expiraEm, agoraIso()));
}

export async function carregarConta(db: Db, clienteId: number): Promise<Conta> {
  const [cliente, enderecos] = await db.batch([
    db
      .select({ nome: clientes.nome, email: clientes.email, telefone: clientes.telefone })
      .from(clientes)
      .where(eq(clientes.id, clienteId)),
    db
      .select({
        id: clienteEnderecos.id,
        apelido: clienteEnderecos.apelido,
        endereco: clienteEnderecos.endereco,
        referencia: clienteEnderecos.referencia,
        zonaId: clienteEnderecos.zonaId,
      })
      .from(clienteEnderecos)
      .where(eq(clienteEnderecos.clienteId, clienteId))
      .orderBy(clienteEnderecos.id),
  ]);
  const dados = cliente[0];
  if (!dados) throw new ErroConta(404, "conta_nao_encontrada", "Conta não encontrada.");
  return { cliente: dados, enderecos };
}

export async function salvarPerfil(db: Db, clienteId: number, perfil: PerfilEntrada) {
  await db
    .update(clientes)
    .set({
      nome: perfil.nome || null,
      telefone: perfil.telefone.trim() ? normalizarTelefone(perfil.telefone) : null,
    })
    .where(eq(clientes.id, clienteId));
}

async function conferirZona(db: Db, zonaId: number | null) {
  if (zonaId === null) return;
  const zona = await db
    .select({ id: zonasEntrega.id })
    .from(zonasEntrega)
    .where(and(eq(zonasEntrega.id, zonaId), eq(zonasEntrega.ativa, true)))
    .get();
  if (!zona) throw new ErroConta(422, "zona_invalida", "Ainda não entregamos nesse bairro.");
}

function valoresEndereco(e: EnderecoEntrada) {
  return {
    apelido: e.apelido,
    endereco: e.endereco,
    referencia: e.referencia || null,
    zonaId: e.zonaId,
  };
}

export async function criarEndereco(db: Db, clienteId: number, e: EnderecoEntrada) {
  const total = await db
    .select({ n: count() })
    .from(clienteEnderecos)
    .where(eq(clienteEnderecos.clienteId, clienteId))
    .get();
  if ((total?.n ?? 0) >= LIMITES_CONTA.enderecos) {
    throw new ErroConta(
      409,
      "limite_enderecos",
      `Você pode guardar até ${String(LIMITES_CONTA.enderecos)} endereços.`,
    );
  }
  await conferirZona(db, e.zonaId);
  const linha = await db
    .insert(clienteEnderecos)
    .values({ clienteId, ...valoresEndereco(e) })
    .returning({ id: clienteEnderecos.id })
    .get();
  return linha.id;
}

export async function editarEndereco(db: Db, clienteId: number, id: number, e: EnderecoEntrada) {
  await conferirZona(db, e.zonaId);
  const resultado = await db
    .update(clienteEnderecos)
    .set(valoresEndereco(e))
    .where(and(eq(clienteEnderecos.id, id), eq(clienteEnderecos.clienteId, clienteId)))
    .run();
  if (resultado.meta.changes === 0) {
    throw new ErroConta(404, "endereco_nao_encontrado", "Endereço não encontrado.");
  }
}

export async function excluirEndereco(db: Db, clienteId: number, id: number) {
  const resultado = await db
    .delete(clienteEnderecos)
    .where(and(eq(clienteEnderecos.id, id), eq(clienteEnderecos.clienteId, clienteId)))
    .run();
  if (resultado.meta.changes === 0) {
    throw new ErroConta(404, "endereco_nao_encontrado", "Endereço não encontrado.");
  }
}

export async function listarPedidosCliente(db: Db, clienteId: number): Promise<PedidoCliente[]> {
  const lista = await db
    .select({
      id: pedidos.id,
      codigo: pedidos.codigo,
      tipo: pedidos.tipo,
      status: pedidos.status,
      criadoEm: pedidos.criadoEm,
      totalCentavos: pedidos.totalCentavos,
      taxaEntregaCentavos: pedidos.taxaEntregaCentavos,
    })
    .from(pedidos)
    .where(eq(pedidos.clienteId, clienteId))
    .orderBy(desc(pedidos.criadoEm))
    .limit(LIMITES_CONTA.pedidos);
  if (lista.length === 0) return [];

  const itens = await db
    .select({
      pedidoId: pedidoItens.pedidoId,
      produtoId: pedidoItens.produtoId,
      nome: pedidoItens.nomeProduto,
      quantidade: pedidoItens.quantidade,
      opcoesJson: pedidoItens.opcoesJson,
      observacao: pedidoItens.observacao,
    })
    .from(pedidoItens)
    .where(
      inArray(
        pedidoItens.pedidoId,
        lista.map((p) => p.id),
      ),
    )
    .orderBy(pedidoItens.id);

  return lista.map(({ id, ...pedido }) => ({
    ...pedido,
    itens: itens
      .filter((item) => item.pedidoId === id)
      .map((item) => ({
        produtoId: item.produtoId,
        nome: item.nome,
        quantidade: item.quantidade,
        observacao: item.observacao,
        opcoes: lerOpcoes(item.opcoesJson),
      })),
  }));
}

function lerOpcoes(json: string): { grupo: string; nome: string }[] {
  try {
    const dados: unknown = JSON.parse(json);
    if (!Array.isArray(dados)) return [];
    return dados.flatMap((o: unknown) =>
      typeof o === "object" &&
      o !== null &&
      "grupo" in o &&
      "nome" in o &&
      typeof o.grupo === "string" &&
      typeof o.nome === "string"
        ? [{ grupo: o.grupo, nome: o.nome }]
        : [],
    );
  } catch {
    return [];
  }
}

const EM_ANDAMENTO: ("novo" | "preparo" | "pronto")[] = ["novo", "preparo", "pronto"];

/**
 * LGPD: apaga a conta, os endereços e as sessões, e tira os dados pessoais dos pedidos
 * já encerrados. Com pedido em andamento, espera (a padaria ainda precisa dos dados).
 */
export async function excluirConta(db: Db, clienteId: number): Promise<void> {
  const emAndamento = db
    .select({ id: pedidos.id })
    .from(pedidos)
    .where(and(eq(pedidos.clienteId, clienteId), inArray(pedidos.status, EM_ANDAMENTO)));
  // Tudo numa operação só: a conta só é apagada se, naquele instante, não houver pedido aberto.
  const [, apagou] = await db.batch([
    db
      .update(pedidos)
      .set({
        clienteNome: null,
        clienteTelefone: null,
        endereco: null,
        referencia: null,
        observacoes: null,
        dataDesejada: null,
        anonimizadoEm: agoraIso(),
      })
      .where(
        and(
          eq(pedidos.clienteId, clienteId),
          notInArray(pedidos.status, EM_ANDAMENTO),
          isNull(pedidos.anonimizadoEm),
          notExists(emAndamento),
        ),
      ),
    db.delete(clientes).where(and(eq(clientes.id, clienteId), notExists(emAndamento))),
  ]);
  if (apagou.meta.changes === 0) {
    throw new ErroConta(
      409,
      "pedido_em_andamento",
      "Você tem um pedido em andamento. Depois que ele for entregue, dá para apagar a conta.",
    );
  }
}
