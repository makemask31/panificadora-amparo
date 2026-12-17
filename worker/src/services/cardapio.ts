import { WHATSAPP, centavosValidos, type Cardapio, type GrupoOpcao } from "@amparo/shared";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/cliente";
import {
  categorias,
  configuracoes,
  gruposOpcao,
  opcoes,
  produtoGruposOpcao,
  produtos,
  reels,
  zonasEntrega,
} from "../db/schema";

/**
 * Cardápio público: categorias ativas, produtos não excluídos e disponíveis
 * (produto "em pausa" sai do cardápio até voltar), grupos de opções, vídeos
 * ativos, bairros de entrega e configurações públicas. Uma ida ao banco (batch do D1).
 */
export async function carregarCardapio(
  db: Db,
  publico: { turnstileSiteKey: string | null; loginGoogle: boolean },
): Promise<Cardapio> {
  const [linhasCategorias, linhasProdutos, linhasOpcoes, linhasReels, linhasConfig, linhasZonas] =
    await db.batch([
      db
        .select({
          id: categorias.id,
          nome: categorias.nome,
          slug: categorias.slug,
          exibicao: categorias.exibicao,
        })
        .from(categorias)
        .where(eq(categorias.ativa, true))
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
        })
        .from(produtos)
        .where(and(isNull(produtos.excluidoEm), eq(produtos.disponivel, true)))
        .orderBy(asc(produtos.ordem), asc(produtos.id)),
      db
        // Aliases explícitos: no batch do D1 as linhas voltam como objeto por nome de coluna,
        // e "id"/"nome" de grupos_opcao e opcoes se sobrescreveriam.
        .select({
          produtoId: sql<number>`${produtoGruposOpcao.produtoId}`.as("pgo_produto_id"),
          grupoId: sql<number>`${gruposOpcao.id}`.as("grupo_id"),
          grupoNome: sql<string>`${gruposOpcao.nome}`.as("grupo_nome"),
          minEscolhas: sql<number>`${gruposOpcao.minEscolhas}`.as("grupo_min"),
          maxEscolhas: sql<number>`${gruposOpcao.maxEscolhas}`.as("grupo_max"),
          opcaoId: sql<number>`${opcoes.id}`.as("opcao_id"),
          opcaoNome: sql<string>`${opcoes.nome}`.as("opcao_nome"),
          acrescimoCentavos: sql<number>`${opcoes.acrescimoCentavos}`.as("opcao_acrescimo"),
        })
        .from(produtoGruposOpcao)
        .innerJoin(gruposOpcao, eq(gruposOpcao.id, produtoGruposOpcao.grupoId))
        .innerJoin(opcoes, eq(opcoes.grupoId, gruposOpcao.id))
        .where(eq(opcoes.ativa, true))
        .orderBy(
          asc(produtoGruposOpcao.produtoId),
          asc(produtoGruposOpcao.ordem),
          asc(opcoes.ordem),
          asc(opcoes.id),
        ),
      db
        .select({
          id: reels.id,
          titulo: reels.titulo,
          video: reels.video,
          poster: reels.poster,
          legenda: reels.legenda,
          produtoId: reels.produtoId,
        })
        .from(reels)
        .where(eq(reels.ativo, true))
        .orderBy(asc(reels.ordem), asc(reels.id)),
      db
        .select({ chave: configuracoes.chave, valor: configuracoes.valor })
        .from(configuracoes)
        .where(inArray(configuracoes.chave, ["whatsapp", "pedido_minimo_centavos"])),
      db
        .select({
          id: zonasEntrega.id,
          bairro: zonasEntrega.bairro,
          taxaCentavos: zonasEntrega.taxaCentavos,
        })
        .from(zonasEntrega)
        .where(eq(zonasEntrega.ativa, true))
        .orderBy(asc(zonasEntrega.ordem), asc(zonasEntrega.bairro)),
    ]);

  const idsVisiveis = new Set(linhasProdutos.map((produto) => produto.id));
  const config = new Map(linhasConfig.map((linha) => [linha.chave, linha.valor]));
  const whatsapp = config.get("whatsapp")?.replace(/\D/g, "") ?? "";
  const minimo = Number(config.get("pedido_minimo_centavos") ?? "");

  const gruposPorProduto = new Map<number, Map<number, GrupoOpcao>>();
  for (const linha of linhasOpcoes) {
    let grupos = gruposPorProduto.get(linha.produtoId);
    if (!grupos) {
      grupos = new Map();
      gruposPorProduto.set(linha.produtoId, grupos);
    }
    let grupo = grupos.get(linha.grupoId);
    if (!grupo) {
      grupo = {
        id: linha.grupoId,
        nome: linha.grupoNome,
        minEscolhas: linha.minEscolhas,
        maxEscolhas: linha.maxEscolhas,
        opcoes: [],
      };
      grupos.set(linha.grupoId, grupo);
    }
    grupo.opcoes.push({
      id: linha.opcaoId,
      nome: linha.opcaoNome,
      acrescimoCentavos: linha.acrescimoCentavos,
    });
  }

  return {
    loja: {
      whatsapp: WHATSAPP.test(whatsapp) ? whatsapp : null,
      pedidoMinimoCentavos: centavosValidos(minimo) && minimo > 0 ? minimo : null,
      turnstileSiteKey: publico.turnstileSiteKey,
      loginGoogle: publico.loginGoogle,
    },
    zonasEntrega: linhasZonas,
    // Vídeo de produto pausado/excluído continua no feed, mas sem o botão "pedir este".
    reels: linhasReels.map((reel) => ({
      ...reel,
      produtoId: reel.produtoId !== null && idsVisiveis.has(reel.produtoId) ? reel.produtoId : null,
    })),
    categorias: linhasCategorias.map((categoria) => ({
      ...categoria,
      produtos: linhasProdutos
        .filter((produto) => produto.categoriaId === categoria.id)
        .map((produto) => ({
          ...produto,
          grupos: [...(gruposPorProduto.get(produto.id)?.values() ?? [])],
        })),
    })),
  };
}
