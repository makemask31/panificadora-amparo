import { describe, expect, it } from "vitest";
import { CAMINHO_MIDIA, produtoSchema } from "./cardapio";

describe("CAMINHO_MIDIA", () => {
  it("aceita só mídia do próprio site", () => {
    expect(CAMINHO_MIDIA.test("/img/produtos/pudim.webp")).toBe(true);
    expect(CAMINHO_MIDIA.test("/media/reels/forno-1.mp4")).toBe(true);
  });

  it("recusa URL externa, travessia de pasta e esquemas perigosos", () => {
    for (const caminho of [
      "https://exemplo.com/x.webp",
      "//exemplo.com/x.webp",
      "/img/../segredo.webp",
      "/img/produtos/x.svg",
      // eslint-disable-next-line no-script-url -- caso de teste: o regex precisa recusar este esquema
      "javascript:alert(1)",
      "data:image/webp;base64,AAAA",
      "/IMG/produtos/x.webp",
    ]) {
      expect(CAMINHO_MIDIA.test(caminho), caminho).toBe(false);
    }
  });
});

describe("produtoSchema", () => {
  const base = {
    id: 1,
    categoriaId: 1,
    nome: "Pudim",
    descricao: "",
    composicao: null,
    medida: null,
    precoCentavos: null,
    foto: null,
    sobEncomenda: false,
    grupos: [],
  };

  it("aceita produto sem preço (sob consulta)", () => {
    expect(produtoSchema.parse(base).precoCentavos).toBeNull();
  });

  it("recusa preço fracionado ou negativo", () => {
    expect(produtoSchema.safeParse({ ...base, precoCentavos: 10.5 }).success).toBe(false);
    expect(produtoSchema.safeParse({ ...base, precoCentavos: -1 }).success).toBe(false);
  });
});
