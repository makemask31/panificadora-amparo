import { MIDIA_ACEITA, type TipoMidia } from "@amparo/shared";

/** Confere os primeiros bytes: a extensão/tipo declarado não basta (um .png pode ser HTML). */
export function conteudoConfere(tipo: TipoMidia, bytes: Uint8Array): boolean {
  const igual = (inicio: number, esperado: number[]) =>
    esperado.every((valor, i) => bytes[inicio + i] === valor);
  const texto = (inicio: number, valor: string) =>
    igual(inicio, Array.from(new TextEncoder().encode(valor)));
  switch (tipo) {
    case "image/webp":
      return texto(0, "RIFF") && texto(8, "WEBP");
    case "image/jpeg":
      return igual(0, [0xff, 0xd8, 0xff]);
    case "image/png":
      return igual(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "video/mp4":
      return texto(4, "ftyp");
    case "video/webm":
      return igual(0, [0x1a, 0x45, 0xdf, 0xa3]);
    case "text/vtt": {
      // "WEBVTT" seguido de quebra de linha, espaço ou fim (como manda a especificação).
      const inicio = igual(0, [0xef, 0xbb, 0xbf]) ? 3 : 0;
      const depois = bytes[inicio + 6];
      return (
        texto(inicio, "WEBVTT") &&
        (depois === undefined || [0x0a, 0x0d, 0x20, 0x09].includes(depois))
      );
    }
  }
}

export function ehTipoAceito(tipo: string): tipo is TipoMidia {
  return Object.hasOwn(MIDIA_ACEITA, tipo);
}

/** Caminho público servido pelo Worker a partir do R2 (nome sempre gerado pelo servidor). */
export const CAMINHO_PUBLICO =
  /^\/media\/(fotos|reels|legendas)\/[a-f0-9-]{36}\.(webp|jpg|png|mp4|webm|vtt)$/;

export function novaChave(tipo: TipoMidia): string {
  const { pasta, extensao } = MIDIA_ACEITA[tipo];
  return `${pasta}/${crypto.randomUUID()}.${extensao}`;
}

/** Entrega um arquivo do R2 com suporte a Range (vídeo no iPhone precisa). */
export async function servirMidia(
  bucket: R2Bucket,
  caminho: string,
  pedido: Request,
): Promise<Response> {
  if (!CAMINHO_PUBLICO.test(caminho)) return new Response("Não encontrado.", { status: 404 });
  const chave = caminho.slice("/media/".length);
  const temRange = pedido.headers.has("Range");
  const objeto = await bucket.get(chave, temRange ? { range: pedido.headers } : {});
  if (!objeto) {
    return new Response("Não encontrado.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  const cabecalhos = new Headers();
  objeto.writeHttpMetadata(cabecalhos);
  cabecalhos.set("ETag", objeto.httpEtag);
  cabecalhos.set("Accept-Ranges", "bytes");
  // O nome do arquivo é um UUID novo a cada envio: o conteúdo nunca muda.
  cabecalhos.set("Cache-Control", "public, max-age=31536000, immutable");
  cabecalhos.set("Content-Disposition", "inline");

  const faixa = objeto.range as { offset?: number; length?: number } | undefined;
  if (temRange && faixa?.offset !== undefined && faixa.length !== undefined) {
    const fim = faixa.offset + faixa.length - 1;
    cabecalhos.set(
      "Content-Range",
      `bytes ${String(faixa.offset)}-${String(fim)}/${String(objeto.size)}`,
    );
    cabecalhos.set("Content-Length", String(faixa.length));
    return new Response(objeto.body, { status: 206, headers: cabecalhos });
  }
  cabecalhos.set("Content-Length", String(objeto.size));
  return new Response(objeto.body, { status: 200, headers: cabecalhos });
}
