import { z } from "zod";
import { VALOR_MAXIMO_CENTAVOS } from "./dinheiro";

/** Fotos e vídeos só podem vir do próprio site: /img (estático) ou /media (R2, Fase 3). */
export const CAMINHO_MIDIA =
  /^\/(?:img|media)\/[a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*\.(?:webp|avif|jpg|jpeg|png|mp4|webm)$/;

/** Legenda dos vídeos (WebVTT), sempre enviada pelo painel para o R2. */
export const CAMINHO_LEGENDA = /^\/media\/legendas\/[a-z0-9-]+\.vtt$/;

const id = z.number().int().positive();
const centavos = z.number().int().min(0).max(VALOR_MAXIMO_CENTAVOS);

export const opcaoSchema = z.object({
  id,
  nome: z.string().min(1).max(80),
  acrescimoCentavos: centavos,
});

export const grupoOpcaoSchema = z.object({
  id,
  nome: z.string().min(1).max(40),
  minEscolhas: z.number().int().min(0),
  maxEscolhas: z.number().int().min(1),
  opcoes: z.array(opcaoSchema),
});

export const produtoSchema = z.object({
  id,
  categoriaId: id,
  nome: z.string().min(1).max(120),
  descricao: z.string().max(600),
  composicao: z.string().max(200).nullable(),
  medida: z.string().max(40).nullable(),
  /** `null` = "Sob consulta" (preço ainda não definido). */
  precoCentavos: centavos.nullable(),
  foto: z.string().regex(CAMINHO_MIDIA).nullable(),
  sobEncomenda: z.boolean(),
  grupos: z.array(grupoOpcaoSchema),
});

export const categoriaSchema = z.object({
  id,
  nome: z.string().min(1).max(60),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  exibicao: z.enum(["lista", "carrossel"]),
  produtos: z.array(produtoSchema),
});

/** Número oficial no formato internacional, só dígitos: 55 + DDD + número. */
export const WHATSAPP = /^55\d{10,11}$/;

export const lojaSchema = z.object({
  /** `null` enquanto a padaria não informar o número oficial. */
  whatsapp: z.string().regex(WHATSAPP).nullable(),
  /** Pedido mínimo para entrega (só vale quando todos os itens têm preço). */
  pedidoMinimoCentavos: centavos.nullable(),
  /** Chave pública do Cloudflare Turnstile; `null` = não configurado (pedidos só em localhost). */
  turnstileSiteKey: z
    .string()
    .regex(/^[0-9A-Za-z_-]{10,100}$/)
    .nullable(),
  /** "Entrar com Google" configurado (área do cliente disponível). */
  loginGoogle: z.boolean(),
});

/** Bairros atendidos e a taxa de cada um (cadastrados pela padaria no painel). */
export const zonaEntregaSchema = z.object({
  id,
  bairro: z.string().min(1).max(80),
  taxaCentavos: z.number().int().min(0).max(100_000),
});

/** "Direto do forno": vídeo vertical ligado (ou não) a um produto do cardápio. */
export const reelSchema = z.object({
  id,
  titulo: z.string().min(1).max(80),
  video: z.string().regex(CAMINHO_MIDIA),
  poster: z.string().regex(CAMINHO_MIDIA).nullable(),
  legenda: z.string().regex(CAMINHO_LEGENDA).nullable(),
  produtoId: id.nullable(),
});

export const cardapioSchema = z.object({
  loja: lojaSchema,
  categorias: z.array(categoriaSchema),
  reels: z.array(reelSchema),
  zonasEntrega: z.array(zonaEntregaSchema),
});

export type Opcao = z.infer<typeof opcaoSchema>;
export type GrupoOpcao = z.infer<typeof grupoOpcaoSchema>;
export type Produto = z.infer<typeof produtoSchema>;
export type Categoria = z.infer<typeof categoriaSchema>;
export type Loja = z.infer<typeof lojaSchema>;
export type Reel = z.infer<typeof reelSchema>;
export type ZonaEntrega = z.infer<typeof zonaEntregaSchema>;
export type Cardapio = z.infer<typeof cardapioSchema>;
