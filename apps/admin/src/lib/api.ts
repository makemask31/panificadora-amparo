import { erroApiSchema } from "@amparo/shared";

/** Erro com mensagem pronta para mostrar no painel. */
export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ErroApi";
  }
}

async function tratar<T>(resposta: Response): Promise<T> {
  const corpo: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = erroApiSchema.safeParse(corpo);
    const padrao =
      resposta.status === 403
        ? "Sem permissão. Entre de novo pelo login da Cloudflare."
        : "Não foi possível salvar. Tente de novo.";
    throw new ErroApi(resposta.status, erro.success ? (erro.data.mensagem ?? padrao) : padrao);
  }
  return corpo as T;
}

/** Chamada à API do painel (a sessão do Cloudflare Access vai no cookie do próprio site). */
export async function api<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  let resposta: Response;
  try {
    resposta = await fetch(`/api/admin${caminho}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? null : JSON.stringify(corpo),
      credentials: "same-origin",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ErroApi(0, "Sem conexão. Confira a internet e tente de novo.");
  }
  return tratar<T>(resposta);
}

/** Envia foto, vídeo ou legenda para o R2 e devolve o caminho público (/media/...). */
export async function enviarArquivo(arquivo: File): Promise<string> {
  const tipo = arquivo.name.toLowerCase().endsWith(".vtt") ? "text/vtt" : arquivo.type;
  let resposta: Response;
  try {
    resposta = await fetch("/api/admin/midia", {
      method: "POST",
      headers: { "Content-Type": tipo, Accept: "application/json" },
      body: arquivo,
      credentials: "same-origin",
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new ErroApi(0, "O envio do arquivo falhou. Confira a internet e tente de novo.");
  }
  const { caminho } = await tratar<{ caminho: string }>(resposta);
  return caminho;
}

/** "12,50" → 1250; vazio → null (sob consulta); inválido → NaN. */
export function lerReais(texto: string): number | null {
  const limpo = texto.trim().replace(/^R\$\s*/i, "");
  if (limpo === "") return null;
  if (!/^\d{1,5}([.,]\d{1,2})?$/.test(limpo)) return Number.NaN;
  const [inteiro = "0", fracao = ""] = limpo.replace(".", ",").split(",");
  return Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
}

/** 1250 → "12,50"; null → "". */
export function mostrarReais(centavos: number | null): string {
  if (centavos === null) return "";
  return (centavos / 100).toFixed(2).replace(".", ",");
}
