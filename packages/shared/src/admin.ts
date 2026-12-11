import { z } from "zod";
import { CAMINHO_LEGENDA, CAMINHO_MIDIA, WHATSAPP } from "./cardapio";
import { VALOR_MAXIMO_CENTAVOS } from "./dinheiro";

/** Papéis do painel: o dono mexe em tudo; a cozinha só vê e anda com os pedidos. */
export const PAPEIS = ["dono", "cozinha"] as const;
export type Papel = (typeof PAPEIS)[number];

export const STATUS_PEDIDO = ["novo", "preparo", "pronto", "entregue", "cancelado"] as const;
export type StatusPedido = (typeof STATUS_PEDIDO)[number];

/** Caminho permitido de cada status (o servidor recusa pulos e volta atrás). */
export const TRANSICOES: Readonly<Record<StatusPedido, readonly StatusPedido[]>> = {
  novo: ["preparo", "cancelado"],
  preparo: ["pronto", "cancelado"],
  pronto: ["entregue", "cancelado"],
  entregue: [],
  cancelado: [],
};

export const ROTULO_STATUS: Readonly<Record<StatusPedido, string>> = {
  novo: "Novo",
  preparo: "Em preparo",
  pronto: "Pronto",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const texto = (min: number, max: number) => z.string().trim().min(min).max(max);
const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const centavos = z.number().int().min(0).max(VALOR_MAXIMO_CENTAVOS);
const idPositivo = z.number().int().positive();
const ordem = z.number().int().min(0).max(9999);

export const produtoAdminSchema = z.strictObject({
  categoriaId: idPositivo,
  nome: texto(1, 120),
  descricao: z.string().trim().max(600),
  composicao: textoOpcional(200),
  medida: textoOpcional(40),
  /** `null` = "Sob consulta". */
  precoCentavos: centavos.nullable(),
  foto: z.string().regex(CAMINHO_MIDIA).nullable(),
  sobEncomenda: z.boolean(),
  disponivel: z.boolean(),
  ordem,
  grupoIds: z.array(idPositivo).max(10),
});
export const produtoAdminParcialSchema = produtoAdminSchema.partial();

export const categoriaAdminSchema = z.strictObject({
  nome: texto(1, 60),
  exibicao: z.enum(["lista", "carrossel"]),
  ordem,
  ativa: z.boolean(),
});

export const opcaoAdminSchema = z.strictObject({
  nome: texto(1, 80).optional(),
  acrescimoCentavos: centavos.optional(),
  ativa: z.boolean().optional(),
});

export const zonaAdminSchema = z.strictObject({
  bairro: texto(1, 80),
  taxaCentavos: z.number().int().min(0).max(100_000),
  ativa: z.boolean(),
  ordem,
});

export const configAdminSchema = z.strictObject({
  whatsapp: z.string().regex(WHATSAPP).nullable(),
  pedidoMinimoCentavos: centavos.nullable(),
});

export const reelAdminSchema = z.strictObject({
  titulo: texto(1, 80),
  video: z.string().regex(CAMINHO_MIDIA),
  poster: z.string().regex(CAMINHO_MIDIA).nullable(),
  legenda: z.string().regex(CAMINHO_LEGENDA).nullable(),
  produtoId: idPositivo.nullable(),
  ordem,
  ativo: z.boolean(),
});
export const reelAdminParcialSchema = reelAdminSchema.partial();

export const mesaAdminSchema = z.strictObject({ numero: z.number().int().min(1).max(999) });
export const mesaAtualizarSchema = z.strictObject({
  ativa: z.boolean().optional(),
  /** Gera um QR novo (o antigo para de funcionar na hora). */
  novoToken: z.literal(true).optional(),
});

/** Troca de status com o status que a tela viu: se outra pessoa já mexeu, o servidor recusa (409). */
export const statusPedidoSchema = z.strictObject({
  de: z.enum(STATUS_PEDIDO),
  para: z.enum(STATUS_PEDIDO),
});

/** Impressão da comanda: a 1ª via é "reservada" por uma tela só; reimpressão é sempre manual. */
export const impressaoSchema = z.strictObject({ reimpressao: z.boolean() });

export const usuarioAdminSchema = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  papel: z.enum(PAPEIS),
  ativo: z.boolean(),
});

export type ProdutoAdminEntrada = z.input<typeof produtoAdminSchema>;
export type CategoriaAdminEntrada = z.input<typeof categoriaAdminSchema>;
export type ZonaAdminEntrada = z.input<typeof zonaAdminSchema>;
export type ConfigAdmin = z.infer<typeof configAdminSchema>;
export type ReelAdminEntrada = z.input<typeof reelAdminSchema>;

export interface EuAdmin {
  email: string;
  papel: Papel;
}

export interface ProdutoAdmin {
  id: number;
  categoriaId: number;
  nome: string;
  descricao: string;
  composicao: string | null;
  medida: string | null;
  precoCentavos: number | null;
  foto: string | null;
  sobEncomenda: boolean;
  disponivel: boolean;
  ordem: number;
  grupoIds: number[];
}

export interface CategoriaAdmin {
  id: number;
  nome: string;
  slug: string;
  exibicao: "lista" | "carrossel";
  ordem: number;
  ativa: boolean;
}

export interface GrupoAdmin {
  id: number;
  nome: string;
  minEscolhas: number;
  maxEscolhas: number;
  opcoes: { id: number; nome: string; acrescimoCentavos: number; ativa: boolean }[];
}

export interface PedidoAdmin {
  id: number;
  codigo: string;
  tipo: "mesa" | "retirada" | "entrega";
  status: StatusPedido;
  mesaNumero: number | null;
  clienteNome: string | null;
  clienteTelefone: string | null;
  endereco: string | null;
  referencia: string | null;
  bairro: string | null;
  dataDesejada: string | null;
  subtotalCentavos: number | null;
  taxaEntregaCentavos: number;
  totalCentavos: number | null;
  criadoEm: string;
  /** Quando a comanda saiu na impressora da cozinha (`null` = ainda não). */
  impressoEm: string | null;
  itens: {
    nome: string;
    quantidade: number;
    precoUnitarioCentavos: number | null;
    totalCentavos: number | null;
    opcoes: { grupo: string; nome: string }[];
    observacao: string | null;
  }[];
}

export interface MesaAdmin {
  id: number;
  numero: number;
  token: string;
  ativa: boolean;
}

export interface ZonaAdmin {
  id: number;
  bairro: string;
  taxaCentavos: number;
  ativa: boolean;
  ordem: number;
}

export interface ReelAdmin {
  id: number;
  titulo: string;
  video: string;
  poster: string | null;
  legenda: string | null;
  produtoId: number | null;
  ordem: number;
  ativo: boolean;
}

export interface UsuarioAdmin {
  id: number;
  email: string;
  papel: Papel;
  ativo: boolean;
}

/** Tipos de arquivo aceitos no upload (conferidos também pelos primeiros bytes no servidor). */
export const MIDIA_ACEITA = {
  "image/webp": { pasta: "fotos", extensao: "webp", maximo: 5 * 1024 * 1024 },
  "image/jpeg": { pasta: "fotos", extensao: "jpg", maximo: 5 * 1024 * 1024 },
  "image/png": { pasta: "fotos", extensao: "png", maximo: 5 * 1024 * 1024 },
  "video/mp4": { pasta: "reels", extensao: "mp4", maximo: 40 * 1024 * 1024 },
  "video/webm": { pasta: "reels", extensao: "webm", maximo: 40 * 1024 * 1024 },
  "text/vtt": { pasta: "legendas", extensao: "vtt", maximo: 200 * 1024 },
} as const;
export type TipoMidia = keyof typeof MIDIA_ACEITA;
