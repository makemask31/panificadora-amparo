import type { PedidoCliente, Produto } from "@amparo/shared";
import { describe, expect, it } from "vitest";
import { refazerPedido, rotuloStatus, telefoneLegivel } from "./conta";
import { QUANTIDADE_MAXIMA } from "./sacola";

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

function pedido(itens: PedidoCliente["itens"]): PedidoCliente {
  return {
    codigo: "ABC234",
    tipo: "retirada",
    status: "entregue",
    criadoEm: "2026-12-17T14:00:00.000Z",
    totalCentavos: null,
    taxaEntregaCentavos: 0,
    itens,
  };
}

describe("pedir de novo", () => {
  it("refaz itens achando as opções pelo nome, com observação e quantidade", () => {
    const { itens, faltaram } = refazerPedido(
      pedido([
        {
          produtoId: 8,
          nome: "Bolo confeitado",
          quantidade: 2,
          opcoes: [{ grupo: "Tamanho", nome: "Grande" }],
          observacao: "Feliz aniversário",
        },
        { produtoId: 11, nome: "Pudim", quantidade: 1, opcoes: [], observacao: null },
      ]),
      produtos,
    );
    expect(faltaram).toEqual([]);
    expect(itens).toEqual([
      { produtoId: 8, opcaoIds: [3], observacao: "Feliz aniversário", quantidade: 2 },
      { produtoId: 11, opcaoIds: [], observacao: "", quantidade: 1 },
    ]);
  });

  it("deixa de fora produto que saiu do cardápio e opção que não existe mais", () => {
    const { itens, faltaram } = refazerPedido(
      pedido([
        { produtoId: null, nome: "Produto antigo", quantidade: 1, opcoes: [], observacao: null },
        { produtoId: 99, nome: "Pausado", quantidade: 1, opcoes: [], observacao: null },
        {
          produtoId: 8,
          nome: "Bolo confeitado",
          quantidade: 1,
          opcoes: [{ grupo: "Tamanho", nome: "Gigante" }],
          observacao: null,
        },
        // Sem a opção obrigatória: não passa na validação de hoje.
        { produtoId: 8, nome: "Bolo sem tamanho", quantidade: 1, opcoes: [], observacao: null },
        { produtoId: 11, nome: "Pudim", quantidade: 500, opcoes: [], observacao: null },
      ]),
      produtos,
    );
    expect(faltaram).toEqual(["Produto antigo", "Pausado", "Bolo confeitado", "Bolo sem tamanho"]);
    expect(itens).toEqual([
      { produtoId: 11, opcaoIds: [], observacao: "", quantidade: QUANTIDADE_MAXIMA },
    ]);
  });
});

describe("textos da área do cliente", () => {
  it("telefone guardado vira o formato que o cliente digita", () => {
    expect(telefoneLegivel("5519999990000")).toBe("(19) 99999-0000");
    expect(telefoneLegivel("551938070000")).toBe("(19) 3807-0000");
    expect(telefoneLegivel(null)).toBe("");
  });

  it("status em linguagem do cliente", () => {
    expect(rotuloStatus("pronto", "retirada")).toBe("Pronto para retirar");
    expect(rotuloStatus("pronto", "entrega")).toBe("Pronto para entrega");
    expect(rotuloStatus("entregue", "retirada")).toBe("Retirado");
    expect(rotuloStatus("novo", "mesa")).toBe("Recebido");
  });
});
