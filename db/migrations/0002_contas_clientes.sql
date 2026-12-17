CREATE TABLE `cliente_enderecos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`cliente_id` integer NOT NULL,
	`apelido` text NOT NULL,
	`endereco` text NOT NULL,
	`referencia` text,
	`zona_id` integer,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`zona_id`) REFERENCES `zonas_entrega`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "cliente_enderecos_textos_ck" CHECK(length(apelido) between 1 and 30 and length(endereco) between 1 and 200 and (referencia is null or length(referencia) <= 80))
);
--> statement-breakpoint
CREATE INDEX `cliente_enderecos_cliente_ix` ON `cliente_enderecos` (`cliente_id`);--> statement-breakpoint
CREATE INDEX `cliente_enderecos_zona_ix` ON `cliente_enderecos` (`zona_id`);--> statement-breakpoint
CREATE TABLE `clientes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`google_sub` text NOT NULL,
	`email` text NOT NULL,
	`nome` text,
	`telefone` text,
	`ultimo_acesso_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "clientes_sub_ck" CHECK(length(google_sub) between 1 and 255),
	CONSTRAINT "clientes_email_ck" CHECK(email = lower(email) and length(email) between 3 and 254),
	CONSTRAINT "clientes_textos_ck" CHECK((nome is null or length(nome) <= 80) and (telefone is null or (length(telefone) between 12 and 13 and telefone not glob '*[^0-9]*')))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `clientes_google_sub_unique` ON `clientes` (`google_sub`);--> statement-breakpoint
CREATE TABLE `sessoes_clientes` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`cliente_id` integer NOT NULL,
	`expira_em` text NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sessoes_clientes_hash_ck" CHECK(length(token_hash) = 64 and token_hash not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE INDEX `sessoes_clientes_cliente_ix` ON `sessoes_clientes` (`cliente_id`);--> statement-breakpoint
CREATE INDEX `sessoes_clientes_expira_ix` ON `sessoes_clientes` (`expira_em`);--> statement-breakpoint
ALTER TABLE `pedidos` ADD `cliente_id` integer REFERENCES clientes(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `pedidos_cliente_ix` ON `pedidos` (`cliente_id`,`criado_em`);--> statement-breakpoint
CREATE TRIGGER `clientes_atualizado_em_tg` AFTER UPDATE ON `clientes` FOR EACH ROW WHEN NEW.atualizado_em = OLD.atualizado_em BEGIN UPDATE `clientes` SET atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id; END;
