/**
 * Schema do banco (Cloudflare D1 / SQLite).
 * Regras gerais:
 * - Dinheiro sempre em centavos inteiros; NULL em preco = "Sob consulta".
 * - Datas em texto ISO 8601 UTC (strftime abaixo).
 * - Restrições CHECK repetem no banco as regras da API (defesa em profundidade).
 * - Nos CHECKs as colunas vão sem prefixo de tabela (SQLite não aceita "tabela"."coluna" ali).
 */
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const agora = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;
const criadoEm = () => text("criado_em").notNull().default(agora);
const atualizadoEm = () => text("atualizado_em").notNull().default(agora);
const booleano = (nome: string, padrao: boolean) =>
  integer(nome, { mode: "boolean" }).notNull().default(padrao);

export const categorias = sqliteTable(
  "categorias",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    nome: text("nome").notNull(),
    slug: text("slug").notNull().unique(),
    exibicao: text("exibicao", { enum: ["lista", "carrossel"] })
      .notNull()
      .default("lista"),
    ordem: integer("ordem").notNull().default(0),
    ativa: booleano("ativa", true),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  () => [
    check("categorias_nome_ck", sql`length(nome) between 1 and 60`),
    check(
      "categorias_slug_ck",
      sql`length(slug) between 1 and 60 and slug not glob '*[^a-z0-9-]*'`,
    ),
    check("categorias_exibicao_ck", sql`exibicao in ('lista', 'carrossel')`),
    check("categorias_ativa_ck", sql`ativa in (0, 1)`),
  ],
);

export const produtos = sqliteTable(
  "produtos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    categoriaId: integer("categoria_id")
      .notNull()
      .references(() => categorias.id, { onDelete: "restrict" }),
    nome: text("nome").notNull(),
    descricao: text("descricao").notNull().default(""),
    composicao: text("composicao"),
    medida: text("medida"),
    precoCentavos: integer("preco_centavos"),
    foto: text("foto"),
    sobEncomenda: booleano("sob_encomenda", false),
    disponivel: booleano("disponivel", true),
    ordem: integer("ordem").notNull().default(0),
    excluidoEm: text("excluido_em"),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    index("produtos_categoria_ordem_ix").on(t.categoriaId, t.ordem),
    check("produtos_nome_ck", sql`length(nome) between 1 and 120`),
    check("produtos_descricao_ck", sql`length(descricao) <= 600`),
    check("produtos_composicao_ck", sql`composicao is null or length(composicao) <= 200`),
    check("produtos_medida_ck", sql`medida is null or length(medida) <= 40`),
    check(
      "produtos_preco_ck",
      sql`preco_centavos is null or (preco_centavos between 0 and 1000000)`,
    ),
    check(
      "produtos_foto_ck",
      sql`foto is null or ((foto glob '/img/*' or foto glob '/media/*') and foto not like '%..%' and length(foto) <= 200)`,
    ),
    check("produtos_bool_ck", sql`sob_encomenda in (0, 1) and disponivel in (0, 1)`),
  ],
);

export const gruposOpcao = sqliteTable(
  "grupos_opcao",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    nome: text("nome").notNull().unique(),
    minEscolhas: integer("min_escolhas").notNull().default(0),
    maxEscolhas: integer("max_escolhas").notNull().default(1),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  () => [
    check("grupos_opcao_nome_ck", sql`length(nome) between 1 and 40`),
    check(
      "grupos_opcao_escolhas_ck",
      sql`min_escolhas >= 0 and max_escolhas >= 1 and max_escolhas >= min_escolhas and max_escolhas <= 20`,
    ),
  ],
);

export const opcoes = sqliteTable(
  "opcoes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    grupoId: integer("grupo_id")
      .notNull()
      .references(() => gruposOpcao.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    acrescimoCentavos: integer("acrescimo_centavos").notNull().default(0),
    ordem: integer("ordem").notNull().default(0),
    ativa: booleano("ativa", true),
  },
  (t) => [
    uniqueIndex("opcoes_grupo_nome_ux").on(t.grupoId, t.nome),
    check("opcoes_nome_ck", sql`length(nome) between 1 and 80`),
    check("opcoes_acrescimo_ck", sql`acrescimo_centavos between 0 and 1000000`),
    check("opcoes_ativa_ck", sql`ativa in (0, 1)`),
  ],
);

export const produtoGruposOpcao = sqliteTable(
  "produto_grupos_opcao",
  {
    produtoId: integer("produto_id")
      .notNull()
      .references(() => produtos.id, { onDelete: "cascade" }),
    grupoId: integer("grupo_id")
      .notNull()
      .references(() => gruposOpcao.id, { onDelete: "cascade" }),
    ordem: integer("ordem").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.produtoId, t.grupoId] }),
    index("produto_grupos_opcao_grupo_ix").on(t.grupoId),
  ],
);

export const reels = sqliteTable(
  "reels",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    titulo: text("titulo").notNull(),
    video: text("video").notNull(),
    poster: text("poster"),
    /** Legenda WebVTT (acessibilidade: WCAG 1.2.2). */
    legenda: text("legenda"),
    produtoId: integer("produto_id").references(() => produtos.id, { onDelete: "set null" }),
    ordem: integer("ordem").notNull().default(0),
    ativo: booleano("ativo", true),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    index("reels_ativo_ordem_ix").on(t.ativo, t.ordem),
    index("reels_produto_ix").on(t.produtoId),
    check("reels_titulo_ck", sql`length(titulo) between 1 and 80`),
    check(
      "reels_video_ck",
      sql`video glob '/media/*' and video not like '%..%' and length(video) <= 200`,
    ),
    check(
      "reels_poster_ck",
      sql`poster is null or ((poster glob '/img/*' or poster glob '/media/*') and poster not like '%..%' and length(poster) <= 200)`,
    ),
    check(
      "reels_legenda_ck",
      sql`legenda is null or (legenda glob '/media/legendas/*.vtt' and legenda not like '%..%' and length(legenda) <= 200)`,
    ),
    check("reels_ativo_ck", sql`ativo in (0, 1)`),
  ],
);

export const mesas = sqliteTable(
  "mesas",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    numero: integer("numero").notNull().unique(),
    /** 128 bits aleatórios em hex: impossível adivinhar o QR de outra mesa. */
    token: text("token").notNull().unique(),
    ativa: booleano("ativa", true),
    criadoEm: criadoEm(),
  },
  () => [
    check("mesas_numero_ck", sql`numero between 1 and 999`),
    check("mesas_token_ck", sql`length(token) = 32 and token not glob '*[^0-9a-f]*'`),
    check("mesas_ativa_ck", sql`ativa in (0, 1)`),
  ],
);

export const zonasEntrega = sqliteTable(
  "zonas_entrega",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    bairro: text("bairro").notNull().unique(),
    taxaCentavos: integer("taxa_centavos").notNull(),
    ordem: integer("ordem").notNull().default(0),
    ativa: booleano("ativa", true),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  () => [
    check("zonas_bairro_ck", sql`length(bairro) between 1 and 80`),
    check("zonas_taxa_ck", sql`taxa_centavos between 0 and 100000`),
    check("zonas_ativa_ck", sql`ativa in (0, 1)`),
  ],
);

/**
 * Cliente com conta (login com Google). LGPD: só o necessário; o próprio cliente edita e apaga.
 * `google_sub` é o identificador fixo da conta Google (o e-mail pode mudar).
 */
export const clientes = sqliteTable(
  "clientes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    googleSub: text("google_sub").notNull().unique(),
    email: text("email").notNull(),
    nome: text("nome"),
    telefone: text("telefone"),
    ultimoAcessoEm: text("ultimo_acesso_em").notNull().default(agora),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  () => [
    check("clientes_sub_ck", sql`length(google_sub) between 1 and 255`),
    check("clientes_email_ck", sql`email = lower(email) and length(email) between 3 and 254`),
    check(
      "clientes_textos_ck",
      sql`(nome is null or length(nome) <= 80) and (telefone is null or (length(telefone) between 12 and 13 and telefone not glob '*[^0-9]*'))`,
    ),
  ],
);

export const clienteEnderecos = sqliteTable(
  "cliente_enderecos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    clienteId: integer("cliente_id")
      .notNull()
      .references(() => clientes.id, { onDelete: "cascade" }),
    apelido: text("apelido").notNull(),
    endereco: text("endereco").notNull(),
    referencia: text("referencia"),
    /** Bairro atendido; vira `null` se a padaria remover o bairro. */
    zonaId: integer("zona_id").references(() => zonasEntrega.id, { onDelete: "set null" }),
    criadoEm: criadoEm(),
  },
  (t) => [
    index("cliente_enderecos_cliente_ix").on(t.clienteId),
    index("cliente_enderecos_zona_ix").on(t.zonaId),
    check(
      "cliente_enderecos_textos_ck",
      sql`length(apelido) between 1 and 30 and length(endereco) between 1 and 200 and (referencia is null or length(referencia) <= 80)`,
    ),
  ],
);

/** Sessão do cliente no aparelho. Guarda só o hash do token (o token fica no cookie). */
export const sessoesClientes = sqliteTable(
  "sessoes_clientes",
  {
    tokenHash: text("token_hash").primaryKey(),
    clienteId: integer("cliente_id")
      .notNull()
      .references(() => clientes.id, { onDelete: "cascade" }),
    expiraEm: text("expira_em").notNull(),
    criadoEm: criadoEm(),
  },
  (t) => [
    index("sessoes_clientes_cliente_ix").on(t.clienteId),
    index("sessoes_clientes_expira_ix").on(t.expiraEm),
    check(
      "sessoes_clientes_hash_ck",
      sql`length(token_hash) = 64 and token_hash not glob '*[^0-9a-f]*'`,
    ),
  ],
);

export const pedidos = sqliteTable(
  "pedidos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Código curto aleatório (não sequencial) mostrado ao cliente e na comanda. */
    codigo: text("codigo").notNull().unique(),
    /** UUID gerado pelo celular do cliente: toque duplo ou nova tentativa não duplica o pedido. */
    chaveIdempotencia: text("chave_idempotencia"),
    tipo: text("tipo", { enum: ["mesa", "retirada", "entrega"] }).notNull(),
    status: text("status", { enum: ["novo", "preparo", "pronto", "entregue", "cancelado"] })
      .notNull()
      .default("novo"),
    mesaId: integer("mesa_id").references(() => mesas.id, { onDelete: "restrict" }),
    /** Conta do cliente (quando pediu logado). Apagar a conta só desliga o vínculo. */
    clienteId: integer("cliente_id").references(() => clientes.id, { onDelete: "set null" }),
    clienteNome: text("cliente_nome"),
    clienteTelefone: text("cliente_telefone"),
    endereco: text("endereco"),
    referencia: text("referencia"),
    zonaId: integer("zona_id").references(() => zonasEntrega.id, { onDelete: "restrict" }),
    dataDesejada: text("data_desejada"),
    observacoes: text("observacoes"),
    /** `null` quando algum item ainda não tem preço: total "a confirmar" pela padaria. */
    subtotalCentavos: integer("subtotal_centavos"),
    taxaEntregaCentavos: integer("taxa_entrega_centavos").notNull().default(0),
    totalCentavos: integer("total_centavos"),
    impressoEm: text("impresso_em"),
    /** LGPD: quando os dados pessoais (nome, telefone, endereço) foram apagados pela rotina de retenção. */
    anonimizadoEm: text("anonimizado_em"),
    criadoEm: criadoEm(),
    atualizadoEm: atualizadoEm(),
  },
  (t) => [
    uniqueIndex("pedidos_idempotencia_ux")
      .on(t.chaveIdempotencia)
      .where(sql`chave_idempotencia is not null`),
    index("pedidos_status_criado_ix").on(t.status, t.criadoEm),
    index("pedidos_criado_ix").on(t.criadoEm),
    // Só pedidos ainda com dados pessoais: a rotina da LGPD não relê os já anonimizados.
    index("pedidos_anonimizar_ix")
      .on(t.criadoEm)
      .where(sql`anonimizado_em is null`),
    index("pedidos_mesa_ix").on(t.mesaId),
    index("pedidos_cliente_ix").on(t.clienteId, t.criadoEm),
    index("pedidos_zona_ix").on(t.zonaId),
    check(
      "pedidos_codigo_ck",
      sql`length(codigo) between 6 and 12 and codigo not glob '*[^A-Z0-9]*'`,
    ),
    check(
      "pedidos_idempotencia_ck",
      sql`chave_idempotencia is null or length(chave_idempotencia) between 16 and 64`,
    ),
    check("pedidos_tipo_ck", sql`tipo in ('mesa', 'retirada', 'entrega')`),
    check(
      "pedidos_status_ck",
      sql`status in ('novo', 'preparo', 'pronto', 'entregue', 'cancelado')`,
    ),
    check("pedidos_mesa_ck", sql`tipo <> 'mesa' or mesa_id is not null`),
    check(
      "pedidos_entrega_ck",
      sql`tipo <> 'entrega' or zona_id is not null and (anonimizado_em is not null or (endereco is not null and cliente_telefone is not null))`,
    ),
    check(
      "pedidos_anonimizado_ck",
      sql`anonimizado_em is null or (cliente_nome is null and cliente_telefone is null and endereco is null and referencia is null and observacoes is null and data_desejada is null)`,
    ),
    check(
      "pedidos_textos_ck",
      sql`(cliente_nome is null or length(cliente_nome) <= 80) and (cliente_telefone is null or length(cliente_telefone) <= 20) and (endereco is null or length(endereco) <= 200) and (referencia is null or length(referencia) <= 80) and (observacoes is null or length(observacoes) <= 500) and (data_desejada is null or length(data_desejada) <= 40)`,
    ),
    check(
      "pedidos_valores_ck",
      sql`taxa_entrega_centavos between 0 and 100000 and ((subtotal_centavos is null and total_centavos is null) or (subtotal_centavos is not null and total_centavos is not null and subtotal_centavos between 0 and 1000000 and total_centavos = subtotal_centavos + taxa_entrega_centavos))`,
    ),
  ],
);

export const pedidoItens = sqliteTable(
  "pedido_itens",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    pedidoId: integer("pedido_id")
      .notNull()
      .references(() => pedidos.id, { onDelete: "cascade" }),
    produtoId: integer("produto_id").references(() => produtos.id, { onDelete: "set null" }),
    /** Nome e preço "congelados" no momento do pedido. */
    nomeProduto: text("nome_produto").notNull(),
    /** Preço unitário já com os acréscimos das opções escolhidas. */
    /** `null` = sob consulta no momento do pedido. */
    precoUnitarioCentavos: integer("preco_unitario_centavos"),
    quantidade: integer("quantidade").notNull(),
    opcoesJson: text("opcoes_json").notNull().default("[]"),
    observacao: text("observacao"),
    totalCentavos: integer("total_centavos"),
  },
  (t) => [
    index("pedido_itens_pedido_ix").on(t.pedidoId),
    index("pedido_itens_produto_ix").on(t.produtoId),
    check("pedido_itens_nome_ck", sql`length(nome_produto) between 1 and 120`),
    check("pedido_itens_qtd_ck", sql`quantidade between 1 and 99`),
    check(
      "pedido_itens_valores_ck",
      sql`(preco_unitario_centavos is null and total_centavos is null) or (preco_unitario_centavos is not null and total_centavos is not null and preco_unitario_centavos between 0 and 1000000 and total_centavos = preco_unitario_centavos * quantidade)`,
    ),
    check(
      "pedido_itens_opcoes_ck",
      sql`json_valid(opcoes_json) and json_type(opcoes_json) = 'array' and length(opcoes_json) <= 2000`,
    ),
    check("pedido_itens_obs_ck", sql`observacao is null or length(observacao) <= 200`),
  ],
);

/** Autorização do painel: o Cloudflare Access autentica, esta tabela diz o que cada e-mail pode fazer. */
export const usuariosAdmin = sqliteTable(
  "usuarios_admin",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull().unique(),
    papel: text("papel", { enum: ["dono", "cozinha"] }).notNull(),
    ativo: booleano("ativo", true),
    criadoEm: criadoEm(),
  },
  () => [
    check(
      "usuarios_admin_email_ck",
      sql`email = lower(email) and email like '%_@_%._%' and length(email) <= 254`,
    ),
    check("usuarios_admin_papel_ck", sql`papel in ('dono', 'cozinha')`),
    check("usuarios_admin_ativo_ck", sql`ativo in (0, 1)`),
  ],
);

export const auditoriaAdmin = sqliteTable(
  "auditoria_admin",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull(),
    acao: text("acao", { enum: ["criar", "editar", "excluir", "status", "imprimir"] }).notNull(),
    entidade: text("entidade").notNull(),
    entidadeId: text("entidade_id"),
    antesJson: text("antes_json"),
    depoisJson: text("depois_json"),
    criadoEm: criadoEm(),
  },
  (t) => [
    index("auditoria_admin_criado_ix").on(t.criadoEm),
    check(
      "auditoria_admin_acao_ck",
      sql`acao in ('criar', 'editar', 'excluir', 'status', 'imprimir')`,
    ),
    check(
      "auditoria_admin_json_ck",
      sql`(antes_json is null or json_valid(antes_json)) and (depois_json is null or json_valid(depois_json))`,
    ),
  ],
);

export const configuracoes = sqliteTable(
  "configuracoes",
  {
    chave: text("chave").primaryKey(),
    valor: text("valor").notNull(),
    atualizadoEm: atualizadoEm(),
  },
  () => [
    check(
      "configuracoes_chave_ck",
      sql`length(chave) between 1 and 40 and chave not glob '*[^a-z_]*'`,
    ),
    check("configuracoes_valor_ck", sql`length(valor) <= 2000`),
  ],
);
