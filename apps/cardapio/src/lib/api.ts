import {
  cardapioSchema,
  erroApiSchema,
  mesaRespostaSchema,
  pedidoRespostaSchema,
  type Cardapio,
  type PedidoEntrada,
  type PedidoResposta,
} from "@amparo/shared";

const TEMPO_LIMITE_MS = 10_000;

const comLimite = (signal: AbortSignal, ms = TEMPO_LIMITE_MS) =>
  AbortSignal.any([signal, AbortSignal.timeout(ms)]);

/**
 * Busca o cardápio e valida o formato antes de usar (nada chega na tela sem passar pelo schema).
 * Rede travada não deixa o esqueleto girando para sempre: em 10 s vira erro com "Tentar de novo".
 */
export async function buscarCardapio(signal: AbortSignal): Promise<Cardapio> {
  const resposta = await fetch("/api/cardapio", {
    signal: comLimite(signal),
    headers: { Accept: "application/json" },
  });
  if (!resposta.ok) throw new Error(`Falha ao carregar o cardápio (${String(resposta.status)})`);
  return cardapioSchema.parse(await resposta.json());
}

/** Mesa do QR Code. `null` = token desconhecido ou mesa desativada. */
export async function buscarMesa(
  token: string,
  signal: AbortSignal,
): Promise<{ numero: number } | null> {
  const resposta = await fetch(`/api/mesas/${encodeURIComponent(token)}`, {
    signal: comLimite(signal),
    headers: { Accept: "application/json" },
  });
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error(`Falha ao consultar a mesa (${String(resposta.status)})`);
  return mesaRespostaSchema.parse(await resposta.json());
}

/** Erro de envio com mensagem pronta para mostrar ao cliente. */
export class ErroEnvio extends Error {
  constructor(
    readonly status: number,
    readonly mensagemCliente: string,
  ) {
    super(mensagemCliente);
    this.name = "ErroEnvio";
  }
}

function mensagemPadrao(status: number): string {
  if (status === 429) return "Muitos envios seguidos. Espere um minuto e tente de novo.";
  if (status === 503) return "Os pedidos online ainda não estão ativos. Fale com a padaria.";
  if (status >= 500)
    return "A padaria não recebeu o pedido por um problema no sistema. Tente de novo.";
  return "Não foi possível enviar o pedido. Confira os dados e tente de novo.";
}

/** Envia o pedido. O servidor recalcula tudo; a resposta traz o código e os valores oficiais. */
export async function enviarPedido(
  pedido: PedidoEntrada,
  signal: AbortSignal,
): Promise<PedidoResposta> {
  let resposta: Response;
  try {
    resposta = await fetch("/api/pedidos", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(pedido),
      signal: comLimite(signal, 15_000),
    });
  } catch {
    throw new ErroEnvio(0, "Sem conexão com a padaria. Confira a internet e tente de novo.");
  }
  const corpo: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = erroApiSchema.safeParse(corpo);
    throw new ErroEnvio(
      resposta.status,
      erro.success && erro.data.mensagem ? erro.data.mensagem : mensagemPadrao(resposta.status),
    );
  }
  return pedidoRespostaSchema.parse(corpo);
}
