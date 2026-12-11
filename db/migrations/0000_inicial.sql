CREATE TABLE `auditoria_admin` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`acao` text NOT NULL,
	`entidade` text NOT NULL,
	`entidade_id` text,
	`antes_json` text,
	`depois_json` text,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "auditoria_admin_acao_ck" CHECK(acao in ('criar', 'editar', 'excluir', 'status', 'imprimir')),
	CONSTRAINT "auditoria_admin_json_ck" CHECK((antes_json is null or json_valid(antes_json)) and (depois_json is null or json_valid(depois_json)))
);
--> statement-breakpoint
CREATE INDEX `auditoria_admin_criado_ix` ON `auditoria_admin` (`criado_em`);--> statement-breakpoint
CREATE TABLE `categorias` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nome` text NOT NULL,
	`slug` text NOT NULL,
	`exibicao` text DEFAULT 'lista' NOT NULL,
	`ordem` integer DEFAULT 0 NOT NULL,
	`ativa` integer DEFAULT true NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "categorias_nome_ck" CHECK(length(nome) between 1 and 60),
	CONSTRAINT "categorias_slug_ck" CHECK(length(slug) between 1 and 60 and slug not glob '*[^a-z0-9-]*'),
	CONSTRAINT "categorias_exibicao_ck" CHECK(exibicao in ('lista', 'carrossel')),
	CONSTRAINT "categorias_ativa_ck" CHECK(ativa in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categorias_slug_unique` ON `categorias` (`slug`);--> statement-breakpoint
CREATE TABLE `configuracoes` (
	`chave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "configuracoes_chave_ck" CHECK(length(chave) between 1 and 40 and chave not glob '*[^a-z_]*'),
	CONSTRAINT "configuracoes_valor_ck" CHECK(length(valor) <= 2000)
);
--> statement-breakpoint
CREATE TABLE `grupos_opcao` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nome` text NOT NULL,
	`min_escolhas` integer DEFAULT 0 NOT NULL,
	`max_escolhas` integer DEFAULT 1 NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "grupos_opcao_nome_ck" CHECK(length(nome) between 1 and 40),
	CONSTRAINT "grupos_opcao_escolhas_ck" CHECK(min_escolhas >= 0 and max_escolhas >= 1 and max_escolhas >= min_escolhas and max_escolhas <= 20)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grupos_opcao_nome_unique` ON `grupos_opcao` (`nome`);--> statement-breakpoint
CREATE TABLE `mesas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`numero` integer NOT NULL,
	`token` text NOT NULL,
	`ativa` integer DEFAULT true NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "mesas_numero_ck" CHECK(numero between 1 and 999),
	CONSTRAINT "mesas_token_ck" CHECK(length(token) = 32 and token not glob '*[^0-9a-f]*'),
	CONSTRAINT "mesas_ativa_ck" CHECK(ativa in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mesas_numero_unique` ON `mesas` (`numero`);--> statement-breakpoint
CREATE UNIQUE INDEX `mesas_token_unique` ON `mesas` (`token`);--> statement-breakpoint
CREATE TABLE `opcoes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`grupo_id` integer NOT NULL,
	`nome` text NOT NULL,
	`acrescimo_centavos` integer DEFAULT 0 NOT NULL,
	`ordem` integer DEFAULT 0 NOT NULL,
	`ativa` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`grupo_id`) REFERENCES `grupos_opcao`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "opcoes_nome_ck" CHECK(length(nome) between 1 and 80),
	CONSTRAINT "opcoes_acrescimo_ck" CHECK(acrescimo_centavos between 0 and 1000000),
	CONSTRAINT "opcoes_ativa_ck" CHECK(ativa in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `opcoes_grupo_nome_ux` ON `opcoes` (`grupo_id`,`nome`);--> statement-breakpoint
CREATE TABLE `pedido_itens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pedido_id` integer NOT NULL,
	`produto_id` integer,
	`nome_produto` text NOT NULL,
	`preco_unitario_centavos` integer,
	`quantidade` integer NOT NULL,
	`opcoes_json` text DEFAULT '[]' NOT NULL,
	`observacao` text,
	`total_centavos` integer,
	FOREIGN KEY (`pedido_id`) REFERENCES `pedidos`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`produto_id`) REFERENCES `produtos`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "pedido_itens_nome_ck" CHECK(length(nome_produto) between 1 and 120),
	CONSTRAINT "pedido_itens_qtd_ck" CHECK(quantidade between 1 and 99),
	CONSTRAINT "pedido_itens_valores_ck" CHECK((preco_unitario_centavos is null and total_centavos is null) or (preco_unitario_centavos is not null and total_centavos is not null and preco_unitario_centavos between 0 and 1000000 and total_centavos = preco_unitario_centavos * quantidade)),
	CONSTRAINT "pedido_itens_opcoes_ck" CHECK(json_valid(opcoes_json) and json_type(opcoes_json) = 'array' and length(opcoes_json) <= 2000),
	CONSTRAINT "pedido_itens_obs_ck" CHECK(observacao is null or length(observacao) <= 200)
);
--> statement-breakpoint
CREATE INDEX `pedido_itens_pedido_ix` ON `pedido_itens` (`pedido_id`);--> statement-breakpoint
CREATE INDEX `pedido_itens_produto_ix` ON `pedido_itens` (`produto_id`);--> statement-breakpoint
CREATE TABLE `pedidos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`codigo` text NOT NULL,
	`chave_idempotencia` text,
	`tipo` text NOT NULL,
	`status` text DEFAULT 'novo' NOT NULL,
	`mesa_id` integer,
	`cliente_nome` text,
	`cliente_telefone` text,
	`endereco` text,
	`referencia` text,
	`zona_id` integer,
	`data_desejada` text,
	`observacoes` text,
	`subtotal_centavos` integer,
	`taxa_entrega_centavos` integer DEFAULT 0 NOT NULL,
	`total_centavos` integer,
	`impresso_em` text,
	`anonimizado_em` text,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`mesa_id`) REFERENCES `mesas`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`zona_id`) REFERENCES `zonas_entrega`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "pedidos_codigo_ck" CHECK(length(codigo) between 6 and 12 and codigo not glob '*[^A-Z0-9]*'),
	CONSTRAINT "pedidos_idempotencia_ck" CHECK(chave_idempotencia is null or length(chave_idempotencia) between 16 and 64),
	CONSTRAINT "pedidos_tipo_ck" CHECK(tipo in ('mesa', 'retirada', 'entrega')),
	CONSTRAINT "pedidos_status_ck" CHECK(status in ('novo', 'preparo', 'pronto', 'entregue', 'cancelado')),
	CONSTRAINT "pedidos_mesa_ck" CHECK(tipo <> 'mesa' or mesa_id is not null),
	CONSTRAINT "pedidos_entrega_ck" CHECK(tipo <> 'entrega' or zona_id is not null and (anonimizado_em is not null or (endereco is not null and cliente_telefone is not null))),
	CONSTRAINT "pedidos_anonimizado_ck" CHECK(anonimizado_em is null or (cliente_nome is null and cliente_telefone is null and endereco is null and referencia is null and observacoes is null and data_desejada is null)),
	CONSTRAINT "pedidos_textos_ck" CHECK((cliente_nome is null or length(cliente_nome) <= 80) and (cliente_telefone is null or length(cliente_telefone) <= 20) and (endereco is null or length(endereco) <= 200) and (referencia is null or length(referencia) <= 80) and (observacoes is null or length(observacoes) <= 500) and (data_desejada is null or length(data_desejada) <= 40)),
	CONSTRAINT "pedidos_valores_ck" CHECK(taxa_entrega_centavos between 0 and 100000 and ((subtotal_centavos is null and total_centavos is null) or (subtotal_centavos is not null and total_centavos is not null and subtotal_centavos between 0 and 1000000 and total_centavos = subtotal_centavos + taxa_entrega_centavos)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pedidos_codigo_unique` ON `pedidos` (`codigo`);--> statement-breakpoint
CREATE UNIQUE INDEX `pedidos_idempotencia_ux` ON `pedidos` (`chave_idempotencia`) WHERE chave_idempotencia is not null;--> statement-breakpoint
CREATE INDEX `pedidos_status_criado_ix` ON `pedidos` (`status`,`criado_em`);--> statement-breakpoint
CREATE INDEX `pedidos_criado_ix` ON `pedidos` (`criado_em`);--> statement-breakpoint
CREATE INDEX `pedidos_anonimizar_ix` ON `pedidos` (`criado_em`) WHERE anonimizado_em is null;--> statement-breakpoint
CREATE INDEX `pedidos_mesa_ix` ON `pedidos` (`mesa_id`);--> statement-breakpoint
CREATE INDEX `pedidos_zona_ix` ON `pedidos` (`zona_id`);--> statement-breakpoint
CREATE TABLE `produto_grupos_opcao` (
	`produto_id` integer NOT NULL,
	`grupo_id` integer NOT NULL,
	`ordem` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`produto_id`, `grupo_id`),
	FOREIGN KEY (`produto_id`) REFERENCES `produtos`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`grupo_id`) REFERENCES `grupos_opcao`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `produto_grupos_opcao_grupo_ix` ON `produto_grupos_opcao` (`grupo_id`);--> statement-breakpoint
CREATE TABLE `produtos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`categoria_id` integer NOT NULL,
	`nome` text NOT NULL,
	`descricao` text DEFAULT '' NOT NULL,
	`composicao` text,
	`medida` text,
	`preco_centavos` integer,
	`foto` text,
	`sob_encomenda` integer DEFAULT false NOT NULL,
	`disponivel` integer DEFAULT true NOT NULL,
	`ordem` integer DEFAULT 0 NOT NULL,
	`excluido_em` text,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`categoria_id`) REFERENCES `categorias`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "produtos_nome_ck" CHECK(length(nome) between 1 and 120),
	CONSTRAINT "produtos_descricao_ck" CHECK(length(descricao) <= 600),
	CONSTRAINT "produtos_composicao_ck" CHECK(composicao is null or length(composicao) <= 200),
	CONSTRAINT "produtos_medida_ck" CHECK(medida is null or length(medida) <= 40),
	CONSTRAINT "produtos_preco_ck" CHECK(preco_centavos is null or (preco_centavos between 0 and 1000000)),
	CONSTRAINT "produtos_foto_ck" CHECK(foto is null or ((foto glob '/img/*' or foto glob '/media/*') and foto not like '%..%' and length(foto) <= 200)),
	CONSTRAINT "produtos_bool_ck" CHECK(sob_encomenda in (0, 1) and disponivel in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `produtos_categoria_ordem_ix` ON `produtos` (`categoria_id`,`ordem`);--> statement-breakpoint
CREATE TABLE `reels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`titulo` text NOT NULL,
	`video` text NOT NULL,
	`poster` text,
	`legenda` text,
	`produto_id` integer,
	`ordem` integer DEFAULT 0 NOT NULL,
	`ativo` integer DEFAULT true NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`produto_id`) REFERENCES `produtos`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "reels_titulo_ck" CHECK(length(titulo) between 1 and 80),
	CONSTRAINT "reels_video_ck" CHECK(video glob '/media/*' and video not like '%..%' and length(video) <= 200),
	CONSTRAINT "reels_poster_ck" CHECK(poster is null or ((poster glob '/img/*' or poster glob '/media/*') and poster not like '%..%' and length(poster) <= 200)),
	CONSTRAINT "reels_legenda_ck" CHECK(legenda is null or (legenda glob '/media/legendas/*.vtt' and legenda not like '%..%' and length(legenda) <= 200)),
	CONSTRAINT "reels_ativo_ck" CHECK(ativo in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `reels_ativo_ordem_ix` ON `reels` (`ativo`,`ordem`);--> statement-breakpoint
CREATE INDEX `reels_produto_ix` ON `reels` (`produto_id`);--> statement-breakpoint
CREATE TABLE `usuarios_admin` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`papel` text NOT NULL,
	`ativo` integer DEFAULT true NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "usuarios_admin_email_ck" CHECK(email = lower(email) and email like '%_@_%._%' and length(email) <= 254),
	CONSTRAINT "usuarios_admin_papel_ck" CHECK(papel in ('dono', 'cozinha')),
	CONSTRAINT "usuarios_admin_ativo_ck" CHECK(ativo in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `usuarios_admin_email_unique` ON `usuarios_admin` (`email`);--> statement-breakpoint
CREATE TABLE `zonas_entrega` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`bairro` text NOT NULL,
	`taxa_centavos` integer NOT NULL,
	`ordem` integer DEFAULT 0 NOT NULL,
	`ativa` integer DEFAULT true NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "zonas_bairro_ck" CHECK(length(bairro) between 1 and 80),
	CONSTRAINT "zonas_taxa_ck" CHECK(taxa_centavos between 0 and 100000),
	CONSTRAINT "zonas_ativa_ck" CHECK(ativa in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `zonas_entrega_bairro_unique` ON `zonas_entrega` (`bairro`);