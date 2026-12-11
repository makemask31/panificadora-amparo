import type { Produto } from "@amparo/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { linkWhatsApp, montarAvisoWhatsApp, montarEntrada, validarEntrada } from "./mensagem";
import {
  ITENS_MAXIMOS,
  carregarSacolaSalva,
  chaveDoItem,
  motivoRecusa,
  salvarSacola,
  QUANTIDADE_MAXIMA,
  montarLinhas,
  precoComOpcoes,
  reduzirSacola,
  resumir,
  validarEscolhas,
  type ItemSacola,
} from "./sacola";

const bolo: Produto = {
  id: 8,
  categoriaId: 2,
  nome: "Bolo confeitado",
  descricao: "",
  composicao: null,
  medida: "sob encomenda",
  precoCentavos: 5000,
  foto: null,
  sobEncomenda: true,
  grupos: [
    {
      id: 1,
      nome: "Tamanho",
      minEscolhas: 1,
      maxEscolhas: 1,
      opcoes: [
        { id: 1, nome: "Pequeno", acrescimoCentavos: 0 },
        { id: 3, nome: "Grande", acrescimoCentavos: 2500 },
      ],
    },
  ],
};
const pudim: Produto = { ...bolo, id: 11, nome: "Pudim", precoCentavos: null, grupos: [] };
const produtos = new Map([
  [bolo.id, bolo],
  [pudim.id, pudim],
]);

const adicionar = (itens: ItemSacola[], produtoId: number, opcaoIds: number[], quantidade = 1) =>
  reduzirSacola(itens, { tipo: "adicionar", produtoId, opcaoIds, observacao: "", quantidade });

describe("sacola", () => {
  it("junta o mesmo produto com as mesmas opções e separa opções diferentes", () => {
    let sacola = adicionar([], 8, [3]);
    sacola = adicionar(sacola, 8, [3], 2);
    sacola = adicionar(sacola, 8, [1]);
    expect(sacola.map((i) => [i.opcaoIds, i.quantidade])).toEqual([
      [[3], 3],
      [[1], 1],
    ]);
  });

  it("respeita os limites de quantidade e de itens", () => {
    const sacola = adicionar([], 8, [1], 999);
    expect(sacola[0]?.quantidade).toBe(QUANTIDADE_MAXIMA);
    let cheia: ItemSacola[] = [];
    for (let n = 0; n < ITENS_MAXIMOS + 5; n++) {
      cheia = reduzirSacola(cheia, {
        tipo: "adicionar",
        produtoId: 11,
        opcaoIds: [],
        observacao: `recado ${String(n)}`,
        quantidade: 1,
      });
    }
    expect(cheia).toHaveLength(ITENS_MAXIMOS);
  });

  it("remove o item quando a quantidade chega a zero", () => {
    const sacola = adicionar([], 11, []);
    const chave = sacola[0]?.chave ?? "";
    expect(reduzirSacola(sacola, { tipo: "alterar", chave, delta: -1 })).toEqual([]);
  });

  it("calcula preço com acréscimo e deixa total 'a confirmar' se algum item não tem preço", () => {
    expect(precoComOpcoes(bolo, [3])).toBe(7500);
    expect(precoComOpcoes(pudim, [])).toBeNull();
    const linhas = montarLinhas(adicionar(adicionar([], 8, [3], 2), 11, []), produtos);
    expect(linhas[0]?.total).toBe(15000);
    expect(resumir(linhas)).toEqual({ quantidade: 3, total: null });
    expect(resumir(linhas.slice(0, 1))).toEqual({ quantidade: 2, total: 15000 });
  });

  it("descarta item de produto que saiu do cardápio ou com opção inválida", () => {
    const sacola = adicionar(adicionar(adicionar([], 999, []), 8, [42]), 8, [1]);
    expect(montarLinhas(sacola, produtos).map((l) => l.produto.nome)).toEqual(["Bolo confeitado"]);
  });

  it("exige as opções obrigatórias e o máximo de cada grupo", () => {
    expect(validarEscolhas(bolo, [])).toEqual({ ok: false, grupoId: 1, motivo: "minimo" });
    expect(validarEscolhas(bolo, [1, 3])).toEqual({ ok: false, grupoId: 1, motivo: "maximo" });
    expect(validarEscolhas(bolo, [3])).toEqual({ ok: true });
  });
});

describe("limites e recusas", () => {
  it("a chave do item não depende da ordem das opções", () => {
    expect(chaveDoItem(8, [3, 1], "")).toBe(chaveDoItem(8, [1, 3], ""));
  });

  it("aumentar passa do limite fica no máximo; somar ao existente também", () => {
    const cheio = adicionar([], 8, [1], QUANTIDADE_MAXIMA);
    const chave = cheio[0]?.chave ?? "";
    expect(reduzirSacola(cheio, { tipo: "alterar", chave, delta: 1 })[0]?.quantidade).toBe(
      QUANTIDADE_MAXIMA,
    );
    expect(adicionar(adicionar([], 8, [1], 15), 8, [1], 10)[0]?.quantidade).toBe(QUANTIDADE_MAXIMA);
  });

  it("explica por que recusa em vez de falhar calada", () => {
    const quinze = adicionar([], 8, [1], 15);
    const pedido = { produtoId: 8, opcaoIds: [1], observacao: "", quantidade: 10 };
    expect(motivoRecusa(quinze, pedido)).toMatch(/Máximo de 20/);
    expect(motivoRecusa(quinze, { ...pedido, quantidade: 5 })).toBeNull();

    let cheia: ItemSacola[] = [];
    for (let n = 0; n < ITENS_MAXIMOS; n++) {
      cheia = reduzirSacola(cheia, {
        ...pedido,
        tipo: "adicionar",
        observacao: `r${String(n)}`,
        quantidade: 1,
      });
    }
    expect(motivoRecusa(cheia, { ...pedido, observacao: "nova" })).toMatch(/limite de 30/);
  });
});

describe("sacola salva no aparelho", () => {
  function armazenamentoFalso() {
    const dados = new Map<string, string>();
    return {
      getItem: (k: string) => dados.get(k) ?? null,
      setItem: (k: string, v: string) => {
        dados.set(k, v);
      },
      dados,
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("salva só ids, quantidades e observações e recarrega igual", () => {
    const falso = armazenamentoFalso();
    vi.stubGlobal("sessionStorage", falso);
    const sacola = adicionar(adicionar([], 8, [3], 2), 11, []);
    salvarSacola(sacola);
    const bruto = [...falso.dados.values()][0] ?? "";
    expect(bruto).not.toMatch(/preco|nome|centavos/i);
    expect(carregarSacolaSalva()).toEqual(sacola);
  });

  it("ignora dado adulterado, corrompido ou acima dos limites", () => {
    const falso = armazenamentoFalso();
    vi.stubGlobal("sessionStorage", falso);
    for (const bruto of [
      "{nao e json",
      JSON.stringify([{ produtoId: 8, opcaoIds: [], observacao: "", quantidade: 999 }]),
      JSON.stringify([{ produtoId: -1, opcaoIds: [], observacao: "", quantidade: 1 }]),
      JSON.stringify({ itens: [] }),
    ]) {
      falso.setItem("amparo:sacola:v1", bruto);
      expect(carregarSacolaSalva(), bruto).toEqual([]);
    }
  });

  it("sem armazenamento disponível (navegação privada), segue sem quebrar", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    });
    expect(carregarSacolaSalva()).toEqual([]);
    expect(() => {
      salvarSacola(adicionar([], 11, []));
    }).not.toThrow();
  });
});

describe("envio do pedido", () => {
  const dados = {
    nome: "  Maria   da Silva ",
    telefone: "(19) 99999-0000",
    tipo: "entrega" as const,
    zonaId: 4,
    endereco: "Rua das Flores, 10\n\nCentro",
    referencia: "",
    quando: "sábado, 10h",
  };
  const extra = { chaveIdempotencia: crypto.randomUUID(), mesaToken: null, turnstileToken: "t" };

  it("manda só ids, quantidades e textos: nenhum preço sai do celular", () => {
    const linhas = montarLinhas(adicionar([], 8, [3], 2), produtos);
    const entrada = montarEntrada(linhas, dados, extra);
    expect(entrada.itens).toEqual([{ produtoId: 8, opcaoIds: [3], observacao: "", quantidade: 2 }]);
    expect(JSON.stringify(entrada)).not.toMatch(/centavos|preco/i);
    expect(entrada.zonaId).toBe(4);
    expect(validarEntrada(entrada)).toEqual({});
  });

  it("aponta o erro de cada campo com as mesmas regras do servidor", () => {
    const linhas = montarLinhas(adicionar([], 11, []), produtos);
    const erros = validarEntrada(
      montarEntrada(
        linhas,
        { ...dados, nome: " ", telefone: "12", zonaId: null, endereco: "" },
        extra,
      ),
    );
    expect(erros).toEqual({
      nome: "Informe seu nome.",
      telefone: "Informe um telefone com DDD.",
      zonaId: "Escolha o bairro.",
      endereco: "Informe o endereço de entrega.",
    });
  });

  it("na mesa não pede nome nem telefone e não manda endereço", () => {
    const linhas = montarLinhas(adicionar([], 11, []), produtos);
    const entrada = montarEntrada(
      linhas,
      { ...dados, tipo: "mesa", nome: "", telefone: "" },
      { ...extra, mesaToken: "0123456789abcdef0123456789abcdef" },
    );
    expect(entrada).toMatchObject({ tipo: "mesa", endereco: "", telefone: "" });
    expect(entrada.zonaId).toBeUndefined();
    expect(validarEntrada(entrada)).toEqual({});
  });

  it("o aviso pelo WhatsApp leva o código e não deixa o cliente injetar linhas", () => {
    const linhas = montarLinhas(adicionar([], 8, [3]), produtos);
    const aviso = montarAvisoWhatsApp(
      linhas,
      dados,
      {
        codigo: "ABC234",
        tipo: "entrega",
        mesaNumero: null,
        subtotalCentavos: 7500,
        taxaEntregaCentavos: 700,
        totalCentavos: 8200,
      },
      "Centro",
    );
    expect(aviso).toContain("pedido #ABC234");
    expect(aviso).toMatch(/TOTAL: R\$\s82,00/);
    expect(aviso).toContain("NOME: Maria da Silva");
    expect(aviso).toContain("ENDEREÇO: Rua das Flores, 10 Centro");
    expect(aviso).toContain("BAIRRO: Centro");
  });

  it("só gera link para número oficial válido e codifica o texto", () => {
    expect(linkWhatsApp("5519999990000", "Olá & tchau")).toBe(
      "https://wa.me/5519999990000?text=Ol%C3%A1%20%26%20tchau",
    );
    expect(() => linkWhatsApp("19999990000", "x")).toThrow();
    expect(() => linkWhatsApp("5519999990000@evil.com", "x")).toThrow();
  });
});
