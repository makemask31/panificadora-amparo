import {
  TRANSICOES,
  type CategoriaAdmin,
  type ConfigAdmin,
  type GrupoAdmin,
  type MesaAdmin,
  type PedidoAdmin,
  type ProdutoAdmin,
  type ReelAdmin,
  type StatusPedido,
  type UsuarioAdmin,
  type ZonaAdmin,
  type categoriaAdminSchema,
  type produtoAdminParcialSchema,
  type produtoAdminSchema,
  type reelAdminParcialSchema,
  type reelAdminSchema,
  type usuarioAdminSchema,
  type zonaAdminSchema,
} from "@amparo/shared";
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../db/cliente";
import {
  auditoriaAdmin,
  categorias,
  configuracoes,
  gruposOpcao,
  mesas,
  opcoes,
  pedidoItens,
  pedidos,
  produtoGruposOpcao,
  produtos,
  reels,
  usuariosAdmin,
  zonasEntrega,
} from "../db/schema";

/** Erro com status HTTP e mensagem que pode ir para a tela. */
export class ErroAdmin extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 422,
    readonly codigo: string,
    readonly mensagemCliente: string,
  ) {
    super(codigo);
    this.name = "ErroAdmin";
  }
}

const naoEncontrado = (o: string) => new ErroAdmin(404, "nao_encontrado", `${o} não encontrado.`);
const agora = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

type Acao = "criar" | "editar" | "excluir" | "status" | "imprimir";

/** Registro de quem mudou o quê (sem dados pessoais de cliente). */
function auditar(
  db: Db,
  email: string,
  acao: Acao,
  entidade: string,
  entidadeId: number | string | null,
  antes: unknown,
  depois: unknown,
) {
  return db.insert(auditoriaAdmin).values({
    email,
    acao,
    entidade,
    entidadeId: entidadeId === null ? null : String(entidadeId),
    antesJson: antes === undefined ? null : JSON.stringify(antes),
    depoisJson: depois === undefined ? null : JSON.stringify(depois),
  });
}

function erroDoBanco(erro: unknown): string {
  let atual: unknown = erro;
  while (atual instanceof Error && atual.cause instanceof Error) atual = atual.cause;
  return atual instanceof Error ? atual.message : "";
}

export function gerarSlug(nome: string): string {
  return (
    nome
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "categoria"
  );
}

function gerarTokenMesa(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// ---------------------------------------------------------------- catálogo

export interface Catalogo {
  categorias: CategoriaAdmin[];
  produtos: ProdutoAdmin[];
  grupos: GrupoAdmin[];
  zonas: ZonaAdmin[];
  config: ConfigAdmin;
  mesas: MesaAdmin[];
  reels: ReelAdmin[];
}

export async function carregarCatalogo(db: Db): Promise<Catalogo> {
  const [cats, prods, vinculos, grupos, ops, zonas, conf, listaMesas, listaReels] = await db.batch([
    db
      .select({
        id: categorias.id,
        nome: categorias.nome,
        slug: categorias.slug,
        exibicao: categorias.exibicao,
        ordem: categorias.ordem,
        ativa: categorias.ativa,
      })
      .from(categorias)
      .orderBy(asc(categorias.ordem), asc(categorias.id)),
    db
      .select({
        id: produtos.id,
        categoriaId: produtos.categoriaId,
        nome: produtos.nome,
        descricao: produtos.descricao,
        composicao: produtos.composicao,
        medida: produtos.medida,
        precoCentavos: produtos.precoCentavos,
        foto: produtos.foto,
        sobEncomenda: produtos.sobEncomenda,
        disponivel: produtos.disponivel,
        ordem: produtos.ordem,
      })
      .from(produtos)
      .where(isNull(produtos.excluidoEm))
      .orderBy(asc(produtos.categoriaId), asc(produtos.ordem), asc(produtos.id)),
    db
      .select({ produtoId: produtoGruposOpcao.produtoId, grupoId: produtoGruposOpcao.grupoId })
      .from(produtoGruposOpcao)
      .orderBy(asc(produtoGruposOpcao.ordem)),
    db
      .select({
        id: gruposOpcao.id,
        nome: gruposOpcao.nome,
        minEscolhas: gruposOpcao.minEscolhas,
        maxEscolhas: gruposOpcao.maxEscolhas,
      })
      .from(gruposOpcao)
      .orderBy(asc(gruposOpcao.id)),
    db
      .select({
        id: opcoes.id,
        grupoId: opcoes.grupoId,
        nome: opcoes.nome,
        acrescimoCentavos: opcoes.acrescimoCentavos,
        ativa: opcoes.ativa,
      })
      .from(opcoes)
      .orderBy(asc(opcoes.ordem), asc(opcoes.id)),
    db
      .select({
        id: zonasEntrega.id,
        bairro: zonasEntrega.bairro,
        taxaCentavos: zonasEntrega.taxaCentavos,
        ativa: zonasEntrega.ativa,
        ordem: zonasEntrega.ordem,
      })
      .from(zonasEntrega)
      .orderBy(asc(zonasEntrega.ordem), asc(zonasEntrega.bairro)),
    db.select({ chave: configuracoes.chave, valor: configuracoes.valor }).from(configuracoes),
    db
      .select({ id: mesas.id, numero: mesas.numero, token: mesas.token, ativa: mesas.ativa })
      .from(mesas)
      .orderBy(asc(mesas.numero)),
    db
      .select({
        id: reels.id,
        titulo: reels.titulo,
        video: reels.video,
        poster: reels.poster,
        legenda: reels.legenda,
        produtoId: reels.produtoId,
        ordem: reels.ordem,
        ativo: reels.ativo,
      })
      .from(reels)
      .orderBy(asc(reels.ordem), asc(reels.id)),
  ]);

  const configMap = new Map(conf.map((linha) => [linha.chave, linha.valor]));
  const minimo = Number(configMap.get("pedido_minimo_centavos") ?? "");
  return {
    categorias: cats,
    produtos: prods.map((p) => ({
      ...p,
      grupoIds: vinculos.filter((v) => v.produtoId === p.id).map((v) => v.grupoId),
    })),
    grupos: grupos.map((g) => ({ ...g, opcoes: ops.filter((o) => o.grupoId === g.id) })),
    zonas,
    config: {
      whatsapp: configMap.get("whatsapp") ?? null,
      pedidoMinimoCentavos: Number.isSafeInteger(minimo) && minimo > 0 ? minimo : null,
    },
    mesas: listaMesas,
    reels: listaReels,
  };
}

// ---------------------------------------------------------------- produtos

type DadosProduto = z.infer<typeof produtoAdminSchema>;
type DadosProdutoParcial = z.infer<typeof produtoAdminParcialSchema>;

async function conferirReferencias(db: Db, dados: DadosProdutoParcial) {
  if (dados.categoriaId !== undefined) {
    const categoria = await db
      .select({ id: categorias.id })
      .from(categorias)
      .where(eq(categorias.id, dados.categoriaId))
      .get();
    if (!categoria) throw new ErroAdmin(422, "categoria_invalida", "Categoria não existe.");
  }
  if (dados.grupoIds && dados.grupoIds.length > 0) {
    const existentes = await db
      .select({ id: gruposOpcao.id })
      .from(gruposOpcao)
      .where(inArray(gruposOpcao.id, dados.grupoIds));
    if (existentes.length !== new Set(dados.grupoIds).size) {
      throw new ErroAdmin(422, "grupo_invalido", "Grupo de opções não existe.");
    }
  }
}

const apagarGrupos = (db: Db, produtoId: number) =>
  db.delete(produtoGruposOpcao).where(eq(produtoGruposOpcao.produtoId, produtoId));

const inserirGrupos = (db: Db, produtoId: number, grupoIds: number[]) =>
  [...new Set(grupoIds)].map((grupoId, ordemGrupo) =>
    db.insert(produtoGruposOpcao).values({ produtoId, grupoId, ordem: ordemGrupo + 1 }),
  );

async function lerProduto(db: Db, id: number): Promise<ProdutoAdmin> {
  const catalogo = await carregarCatalogo(db);
  const produto = catalogo.produtos.find((p) => p.id === id);
  if (!produto) throw naoEncontrado("Produto");
  return produto;
}

export async function criarProduto(db: Db, email: string, dados: DadosProduto) {
  await conferirReferencias(db, dados);
  const { grupoIds, ...campos } = dados;
  const criado = await db.insert(produtos).values(campos).returning({ id: produtos.id }).get();
  await db.batch([
    auditar(db, email, "criar", "produto", criado.id, undefined, dados),
    apagarGrupos(db, criado.id),
    ...inserirGrupos(db, criado.id, grupoIds),
  ]);
  return lerProduto(db, criado.id);
}

export async function atualizarProduto(
  db: Db,
  email: string,
  id: number,
  dados: DadosProdutoParcial,
) {
  const antes = await lerProduto(db, id);
  await conferirReferencias(db, dados);
  const { grupoIds, ...campos } = dados;
  const temCampos = Object.values(campos).some((v) => v !== undefined);
  await db.batch([
    auditar(db, email, "editar", "produto", id, antes, dados),
    ...(temCampos ? [db.update(produtos).set(campos).where(eq(produtos.id, id))] : []),
    ...(grupoIds ? [apagarGrupos(db, id), ...inserirGrupos(db, id, grupoIds)] : []),
  ]);
  return lerProduto(db, id);
}

/** Exclusão "suave": some do cardápio e do painel, mas pedidos antigos continuam com o nome. */
export async function excluirProduto(db: Db, email: string, id: number) {
  const antes = await lerProduto(db, id);
  await db.batch([
    db.update(produtos).set({ excluidoEm: agora, disponivel: false }).where(eq(produtos.id, id)),
    auditar(db, email, "excluir", "produto", id, antes, undefined),
  ]);
}

// ---------------------------------------------------------------- categorias e opções

type DadosCategoria = z.infer<typeof categoriaAdminSchema>;

export async function criarCategoria(db: Db, email: string, dados: DadosCategoria) {
  const base = gerarSlug(dados.nome);
  const usados = new Set(
    (await db.select({ slug: categorias.slug }).from(categorias)).map((c) => c.slug),
  );
  let slug = base;
  for (let n = 2; usados.has(slug); n++) slug = `${base}-${String(n)}`;
  const criada = await db
    .insert(categorias)
    .values({ ...dados, slug })
    .returning({ id: categorias.id })
    .get();
  await auditar(db, email, "criar", "categoria", criada.id, undefined, dados);
  return criada;
}

export async function atualizarCategoria(db: Db, email: string, id: number, dados: DadosCategoria) {
  const antes = await db.select().from(categorias).where(eq(categorias.id, id)).get();
  if (!antes) throw naoEncontrado("Categoria");
  await db.batch([
    db.update(categorias).set(dados).where(eq(categorias.id, id)),
    auditar(db, email, "editar", "categoria", id, antes, dados),
  ]);
}

export async function atualizarOpcao(
  db: Db,
  email: string,
  id: number,
  dados: {
    nome?: string | undefined;
    acrescimoCentavos?: number | undefined;
    ativa?: boolean | undefined;
  },
) {
  const antes = await db.select().from(opcoes).where(eq(opcoes.id, id)).get();
  if (!antes) throw naoEncontrado("Opção");
  const campos = Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined));
  if (Object.keys(campos).length === 0) return;
  await db.batch([
    db.update(opcoes).set(campos).where(eq(opcoes.id, id)),
    auditar(db, email, "editar", "opcao", id, antes, campos),
  ]);
}

// ---------------------------------------------------------------- entrega e configurações

type DadosZona = z.infer<typeof zonaAdminSchema>;

export async function salvarZona(db: Db, email: string, id: number | null, dados: DadosZona) {
  try {
    if (id === null) {
      const criada = await db
        .insert(zonasEntrega)
        .values(dados)
        .returning({ id: zonasEntrega.id })
        .get();
      await auditar(db, email, "criar", "zona", criada.id, undefined, dados);
      return;
    }
    const antes = await db.select().from(zonasEntrega).where(eq(zonasEntrega.id, id)).get();
    if (!antes) throw naoEncontrado("Bairro");
    await db.batch([
      db.update(zonasEntrega).set(dados).where(eq(zonasEntrega.id, id)),
      auditar(db, email, "editar", "zona", id, antes, dados),
    ]);
  } catch (erro) {
    if (erroDoBanco(erro).includes("UNIQUE constraint failed: zonas_entrega.bairro")) {
      throw new ErroAdmin(409, "bairro_repetido", "Esse bairro já está cadastrado.");
    }
    throw erro;
  }
}

export async function excluirZona(db: Db, email: string, id: number) {
  const antes = await db.select().from(zonasEntrega).where(eq(zonasEntrega.id, id)).get();
  if (!antes) throw naoEncontrado("Bairro");
  const usado = await db
    .select({ id: pedidos.id })
    .from(pedidos)
    .where(eq(pedidos.zonaId, id))
    .get();
  if (usado) {
    throw new ErroAdmin(
      409,
      "zona_em_uso",
      "Esse bairro já tem pedidos. Desative em vez de excluir.",
    );
  }
  await db.batch([
    db.delete(zonasEntrega).where(eq(zonasEntrega.id, id)),
    auditar(db, email, "excluir", "zona", id, antes, undefined),
  ]);
}

export async function salvarConfig(db: Db, email: string, dados: ConfigAdmin) {
  const valores: [string, string | null][] = [
    ["whatsapp", dados.whatsapp],
    [
      "pedido_minimo_centavos",
      dados.pedidoMinimoCentavos === null ? null : String(dados.pedidoMinimoCentavos),
    ],
  ];
  await db.batch([
    auditar(db, email, "editar", "configuracoes", null, undefined, dados),
    ...valores.map(([chave, valor]) =>
      valor === null
        ? db.delete(configuracoes).where(eq(configuracoes.chave, chave))
        : db
            .insert(configuracoes)
            .values({ chave, valor })
            .onConflictDoUpdate({ target: configuracoes.chave, set: { valor } }),
    ),
  ]);
}

// ---------------------------------------------------------------- Reels

type DadosReel = z.infer<typeof reelAdminSchema>;
type DadosReelParcial = z.infer<typeof reelAdminParcialSchema>;

async function conferirProdutoDoReel(db: Db, produtoId: number | null | undefined) {
  if (produtoId === null || produtoId === undefined) return;
  const existe = await db
    .select({ id: produtos.id })
    .from(produtos)
    .where(and(eq(produtos.id, produtoId), isNull(produtos.excluidoEm)))
    .get();
  if (!existe) throw new ErroAdmin(422, "produto_invalido", "Produto do vídeo não existe.");
}

export async function criarReel(db: Db, email: string, dados: DadosReel) {
  await conferirProdutoDoReel(db, dados.produtoId);
  const criado = await db.insert(reels).values(dados).returning({ id: reels.id }).get();
  await auditar(db, email, "criar", "reel", criado.id, undefined, dados);
  return criado;
}

export async function atualizarReel(db: Db, email: string, id: number, dados: DadosReelParcial) {
  const antes = await db.select().from(reels).where(eq(reels.id, id)).get();
  if (!antes) throw naoEncontrado("Vídeo");
  await conferirProdutoDoReel(db, dados.produtoId);
  await db.batch([
    db.update(reels).set(dados).where(eq(reels.id, id)),
    auditar(db, email, "editar", "reel", id, antes, dados),
  ]);
}

/** Apaga o vídeo e devolve os arquivos do R2 que ficaram sem uso (o chamador remove). */
export async function excluirReel(db: Db, email: string, id: number): Promise<string[]> {
  const antes = await db.select().from(reels).where(eq(reels.id, id)).get();
  if (!antes) throw naoEncontrado("Vídeo");
  await db.batch([
    db.delete(reels).where(eq(reels.id, id)),
    auditar(db, email, "excluir", "reel", id, antes, undefined),
  ]);
  const candidatos = [antes.video, antes.poster, antes.legenda].filter(
    (caminho): caminho is string => caminho?.startsWith("/media/") === true,
  );
  if (candidatos.length === 0) return [];
  // Não apaga arquivo que outro vídeo ou produto ainda usa.
  const [emReels, emProdutos] = await db.batch([
    db.select({ video: reels.video, poster: reels.poster, legenda: reels.legenda }).from(reels),
    db.select({ foto: produtos.foto }).from(produtos),
  ]);
  const emUso = new Set([
    ...emReels.flatMap((r) => [r.video, r.poster, r.legenda]),
    ...emProdutos.map((p) => p.foto),
  ]);
  return candidatos.filter((caminho) => !emUso.has(caminho));
}

// ---------------------------------------------------------------- mesas

export async function criarMesa(db: Db, email: string, numero: number) {
  try {
    const criada = await db
      .insert(mesas)
      .values({ numero, token: gerarTokenMesa() })
      .returning({ id: mesas.id })
      .get();
    await auditar(db, email, "criar", "mesa", criada.id, undefined, { numero });
  } catch (erro) {
    if (erroDoBanco(erro).includes("UNIQUE constraint failed: mesas.numero")) {
      throw new ErroAdmin(409, "mesa_repetida", `A mesa ${String(numero)} já existe.`);
    }
    throw erro;
  }
}

export async function atualizarMesa(
  db: Db,
  email: string,
  id: number,
  dados: { ativa?: boolean | undefined; novoToken?: true | undefined },
) {
  const antes = await db
    .select({ numero: mesas.numero, ativa: mesas.ativa })
    .from(mesas)
    .where(eq(mesas.id, id))
    .get();
  if (!antes) throw naoEncontrado("Mesa");
  const campos: { ativa?: boolean; token?: string } = {};
  if (dados.ativa !== undefined) campos.ativa = dados.ativa;
  if (dados.novoToken) campos.token = gerarTokenMesa();
  if (Object.keys(campos).length === 0) return;
  // O token nunca vai para a auditoria (quem lê o log não deveria conseguir montar o QR).
  await db.batch([
    db.update(mesas).set(campos).where(eq(mesas.id, id)),
    auditar(db, email, "editar", "mesa", id, antes, {
      ativa: dados.ativa,
      novoQrCode: dados.novoToken === true,
    }),
  ]);
}

export async function excluirMesa(db: Db, email: string, id: number) {
  const antes = await db.select({ numero: mesas.numero }).from(mesas).where(eq(mesas.id, id)).get();
  if (!antes) throw naoEncontrado("Mesa");
  const usada = await db
    .select({ id: pedidos.id })
    .from(pedidos)
    .where(eq(pedidos.mesaId, id))
    .get();
  if (usada) {
    throw new ErroAdmin(
      409,
      "mesa_em_uso",
      "Essa mesa já tem pedidos. Desative em vez de excluir.",
    );
  }
  await db.batch([
    db.delete(mesas).where(eq(mesas.id, id)),
    auditar(db, email, "excluir", "mesa", id, antes, undefined),
  ]);
}

// ---------------------------------------------------------------- usuários do painel

type DadosUsuario = z.infer<typeof usuarioAdminSchema>;

export async function listarUsuarios(db: Db): Promise<UsuarioAdmin[]> {
  return db
    .select({
      id: usuariosAdmin.id,
      email: usuariosAdmin.email,
      papel: usuariosAdmin.papel,
      ativo: usuariosAdmin.ativo,
    })
    .from(usuariosAdmin)
    .orderBy(asc(usuariosAdmin.email));
}

export async function salvarUsuario(
  db: Db,
  emailAutor: string,
  id: number | null,
  dados: DadosUsuario,
) {
  if (dados.email === emailAutor) {
    throw new ErroAdmin(409, "proprio_usuario", "Você não pode alterar o seu próprio acesso.");
  }
  try {
    if (id === null) {
      const criado = await db
        .insert(usuariosAdmin)
        .values(dados)
        .returning({ id: usuariosAdmin.id })
        .get();
      await auditar(db, emailAutor, "criar", "usuario", criado.id, undefined, dados);
      return;
    }
    const antes = await db.select().from(usuariosAdmin).where(eq(usuariosAdmin.id, id)).get();
    if (!antes) throw naoEncontrado("Usuário");
    if (antes.email === emailAutor) {
      throw new ErroAdmin(409, "proprio_usuario", "Você não pode alterar o seu próprio acesso.");
    }
    await db.batch([
      db.update(usuariosAdmin).set(dados).where(eq(usuariosAdmin.id, id)),
      auditar(db, emailAutor, "editar", "usuario", id, antes, dados),
    ]);
  } catch (erro) {
    if (erroDoBanco(erro).includes("UNIQUE constraint failed: usuarios_admin.email")) {
      throw new ErroAdmin(409, "email_repetido", "Esse e-mail já tem acesso.");
    }
    throw erro;
  }
}

// ---------------------------------------------------------------- pedidos

export async function listarPedidos(db: Db, filtro: "abertos" | "todos"): Promise<PedidoAdmin[]> {
  const linhas = await db
    .select({
      id: pedidos.id,
      codigo: pedidos.codigo,
      tipo: pedidos.tipo,
      status: pedidos.status,
      mesaNumero: mesas.numero,
      clienteNome: pedidos.clienteNome,
      clienteTelefone: pedidos.clienteTelefone,
      endereco: pedidos.endereco,
      referencia: pedidos.referencia,
      bairro: zonasEntrega.bairro,
      dataDesejada: pedidos.dataDesejada,
      subtotalCentavos: pedidos.subtotalCentavos,
      taxaEntregaCentavos: pedidos.taxaEntregaCentavos,
      totalCentavos: pedidos.totalCentavos,
      criadoEm: pedidos.criadoEm,
      impressoEm: pedidos.impressoEm,
    })
    .from(pedidos)
    .leftJoin(mesas, eq(mesas.id, pedidos.mesaId))
    .leftJoin(zonasEntrega, eq(zonasEntrega.id, pedidos.zonaId))
    .where(filtro === "abertos" ? notInArray(pedidos.status, ["entregue", "cancelado"]) : undefined)
    .orderBy(desc(pedidos.criadoEm))
    .limit(100);
  if (linhas.length === 0) return [];

  const itens = await db
    .select({
      pedidoId: pedidoItens.pedidoId,
      nome: pedidoItens.nomeProduto,
      quantidade: pedidoItens.quantidade,
      precoUnitarioCentavos: pedidoItens.precoUnitarioCentavos,
      totalCentavos: pedidoItens.totalCentavos,
      opcoesJson: pedidoItens.opcoesJson,
      observacao: pedidoItens.observacao,
    })
    .from(pedidoItens)
    .where(
      inArray(
        pedidoItens.pedidoId,
        linhas.map((l) => l.id),
      ),
    )
    .orderBy(asc(pedidoItens.id));

  return linhas.map((linha) => ({
    ...linha,
    mesaNumero: linha.mesaNumero ?? null,
    bairro: linha.bairro ?? null,
    itens: itens
      .filter((item) => item.pedidoId === linha.id)
      .map((item) => ({
        nome: item.nome,
        quantidade: item.quantidade,
        precoUnitarioCentavos: item.precoUnitarioCentavos,
        totalCentavos: item.totalCentavos,
        observacao: item.observacao,
        opcoes: JSON.parse(item.opcoesJson) as { grupo: string; nome: string }[],
      })),
  }));
}

/**
 * Anda com o pedido. `de` é o status que a tela mostrava: se outra pessoa já mudou
 * (duas telas na cozinha), nada acontece e a tela é avisada para recarregar.
 */
export async function mudarStatus(
  db: Db,
  email: string,
  id: number,
  de: StatusPedido,
  para: StatusPedido,
) {
  if (!TRANSICOES[de].includes(para)) {
    throw new ErroAdmin(422, "transicao_invalida", "Esse pedido não pode ir para esse status.");
  }
  const resultado = await db
    .update(pedidos)
    .set({ status: para })
    .where(and(eq(pedidos.id, id), eq(pedidos.status, de)))
    .run();
  if (resultado.meta.changes === 0) {
    const existe = await db
      .select({ id: pedidos.id })
      .from(pedidos)
      .where(eq(pedidos.id, id))
      .get();
    if (!existe) throw naoEncontrado("Pedido");
    throw new ErroAdmin(
      409,
      "status_mudou",
      "Outra pessoa já mudou este pedido. A lista foi atualizada.",
    );
  }
  await auditar(db, email, "status", "pedido", id, { status: de }, { status: para });
}

/**
 * Comanda da cozinha. Na 1ª via, só uma tela "ganha" o pedido (UPDATE ... WHERE impresso_em IS NULL):
 * duas abas abertas ou um recarregamento nunca imprimem em dobro. A reimpressão só registra na auditoria.
 * Devolve `true` quando esta chamada deve imprimir.
 */
export async function registrarImpressao(
  db: Db,
  email: string,
  id: number,
  reimpressao: boolean,
): Promise<boolean> {
  const existe = await db
    .select({ id: pedidos.id, impressoEm: pedidos.impressoEm })
    .from(pedidos)
    .where(eq(pedidos.id, id))
    .get();
  if (!existe) throw naoEncontrado("Pedido");
  if (reimpressao && existe.impressoEm === null) {
    throw new ErroAdmin(409, "ainda_nao_impresso", "Este pedido ainda não foi impresso.");
  }
  if (!reimpressao) {
    const resultado = await db
      .update(pedidos)
      .set({ impressoEm: agora })
      .where(and(eq(pedidos.id, id), isNull(pedidos.impressoEm)))
      .run();
    if (resultado.meta.changes === 0) return false;
  }
  await auditar(db, email, "imprimir", "pedido", id, undefined, { reimpressao });
  return true;
}
