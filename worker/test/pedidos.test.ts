import { CODIGO_PEDIDO, pedidoRespostaSchema } from "@amparo/shared";
import { env, exports } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { criarDb } from "../src/db/cliente";
import { chaveDeRede } from "../src/routes/publico";
import { anonimizarPedidosAntigos } from "../src/services/lgpd";

const ORIGEM = "https://cardapio.exemplo.com.br";
const TOKEN_MESA = "0123456789abcdef0123456789abcdef";
const TOKEN_OK = "turnstile-ok";
const TOKEN_OUTRO_SITE = "turnstile-de-outro-site";

let telSeq = 0;
const novoTelefone = () => `(19) 9${String(10_000_000 + ++telSeq)}`;

let ipSeq = 0;
const novoIp = () => `203.0.113.${String(++ipSeq % 250)}`;

function pedidoBase(extra: Record<string, unknown> = {}) {
  return {
    chaveIdempotencia: crypto.randomUUID(),
    tipo: "retirada",
    nome: "Maria Teste",
    telefone: novoTelefone(),
    endereco: "",
    referencia: "",
    quando: "sábado, 10h",
    itens: [{ produtoId: 11, opcaoIds: [7], observacao: "", quantidade: 1 }],
    turnstileToken: TOKEN_OK,
    ...extra,
  };
}

interface Envio {
  ip?: string;
  origem?: string | null;
  tipoConteudo?: string;
  corpoBruto?: string;
}

function enviar(corpo: unknown, opcoes: Envio = {}) {
  const headers = new Headers({
    "Content-Type": opcoes.tipoConteudo ?? "application/json",
    "CF-Connecting-IP": opcoes.ip ?? novoIp(),
  });
  if (opcoes.origem !== null) headers.set("Origin", opcoes.origem ?? ORIGEM);
  return exports.default.fetch(
    new Request(`${ORIGEM}/api/pedidos`, {
      method: "POST",
      headers,
      body: opcoes.corpoBruto ?? JSON.stringify(corpo),
    }),
  );
}

const consultar = <T>(sql: string, ...valores: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...valores)
    .first<T>();

beforeAll(async () => {
  // Turnstile simulado: só o token TOKEN_OK passa.
  const fetchOriginal = globalThis.fetch.bind(globalThis);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const requisicao = new Request(entrada, init);
    if (requisicao.url.includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
      const token = (await requisicao.formData()).get("response");
      return Response.json({
        success: token === TOKEN_OK || token === TOKEN_OUTRO_SITE,
        hostname: token === TOKEN_OUTRO_SITE ? "golpe.exemplo" : "cardapio.exemplo.com.br",
        action: "pedido",
      });
    }
    return fetchOriginal(entrada, init);
  });

  await env.DB.batch([
    env.DB.prepare("INSERT INTO mesas (id, numero, token) VALUES (901, 7, ?)").bind(TOKEN_MESA),
    env.DB.prepare(
      "INSERT INTO zonas_entrega (id, bairro, taxa_centavos) VALUES (901, 'Bairro de Teste', 700)",
    ),
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM pedidos"),
    env.DB.prepare("DELETE FROM mesas WHERE id = 901"),
    env.DB.prepare("DELETE FROM zonas_entrega WHERE id = 901"),
    env.DB.prepare("DELETE FROM configuracoes"),
    env.DB.prepare("UPDATE produtos SET preco_centavos = NULL, disponivel = 1"),
    env.DB.prepare("UPDATE opcoes SET acrescimo_centavos = 0"),
  ]);
});

describe("criar pedido", () => {
  it("grava retirada com item sob consulta: total 'a confirmar' e telefone normalizado", async () => {
    const corpo = pedidoBase({ telefone: "(19) 99999-0000" });
    const resposta = await enviar(corpo);
    expect(resposta.status).toBe(201);
    const dados = pedidoRespostaSchema.parse(await resposta.json());
    expect(dados.codigo).toMatch(CODIGO_PEDIDO);
    expect(dados).toMatchObject({ tipo: "retirada", subtotalCentavos: null, totalCentavos: null });

    const pedido = await consultar<{ cliente_telefone: string; data_desejada: string }>(
      "SELECT cliente_telefone, data_desejada FROM pedidos WHERE codigo = ?",
      dados.codigo,
    );
    expect(pedido).toEqual({ cliente_telefone: "5519999990000", data_desejada: "sábado, 10h" });
    const item = await consultar<{ nome_produto: string; opcoes_json: string }>(
      "SELECT i.nome_produto, i.opcoes_json FROM pedido_itens i JOIN pedidos p ON p.id = i.pedido_id WHERE p.codigo = ?",
      dados.codigo,
    );
    expect(item?.nome_produto).toBe("Pudim");
    expect(JSON.parse(item?.opcoes_json ?? "[]")).toEqual([{ grupo: "Porção", nome: "Fatia" }]);
  });

  it("toque duplo não duplica: a mesma chave devolve o mesmo pedido", async () => {
    const corpo = pedidoBase();
    const [a, b] = await Promise.all([enviar(corpo), enviar(corpo)]);
    const codigos = [
      pedidoRespostaSchema.parse(await a.json()).codigo,
      pedidoRespostaSchema.parse(await b.json()).codigo,
    ];
    expect(new Set(codigos).size).toBe(1);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const contagem = await consultar<{ n: number }>(
      "SELECT count(*) AS n FROM pedidos WHERE chave_idempotencia = ?",
      corpo.chaveIdempotencia,
    );
    expect(contagem?.n).toBe(1);
  });

  it("calcula o preço no servidor, com acréscimo de opção e taxa do bairro", async () => {
    await env.DB.batch([
      env.DB.prepare("UPDATE produtos SET preco_centavos = 5000 WHERE id = 8"),
      env.DB.prepare("UPDATE produtos SET preco_centavos = 800 WHERE id = 13"),
      env.DB.prepare("UPDATE opcoes SET acrescimo_centavos = 2500 WHERE id = 3"),
    ]);
    const resposta = await enviar(
      pedidoBase({
        tipo: "entrega",
        zonaId: 901,
        endereco: "Rua das Flores, 10",
        itens: [
          { produtoId: 8, opcaoIds: [3], observacao: "Feliz aniversário!", quantidade: 2 },
          { produtoId: 13, opcaoIds: [], observacao: "", quantidade: 1 },
        ],
      }),
    );
    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({
      subtotalCentavos: 15800,
      taxaEntregaCentavos: 700,
      totalCentavos: 16500,
    });
  });

  it("recusa qualquer tentativa de mandar preço ou campo extra", async () => {
    const comPreco = pedidoBase({ totalCentavos: 1 });
    expect((await enviar(comPreco)).status).toBe(400);
    const itemComPreco = pedidoBase({
      itens: [{ produtoId: 13, opcaoIds: [], observacao: "", quantidade: 1, precoCentavos: 1 }],
    });
    expect((await enviar(itemComPreco)).status).toBe(400);
  });

  it("respeita o pedido mínimo da entrega", async () => {
    await env.DB.batch([
      env.DB.prepare("UPDATE produtos SET preco_centavos = 800 WHERE id = 13"),
      env.DB.prepare(
        "INSERT INTO configuracoes (chave, valor) VALUES ('pedido_minimo_centavos', '3000') ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
      ),
    ]);
    const resposta = await enviar(
      pedidoBase({
        tipo: "entrega",
        zonaId: 901,
        endereco: "Rua das Flores, 10",
        itens: [{ produtoId: 13, opcaoIds: [], observacao: "", quantidade: 1 }],
      }),
    );
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ erro: "pedido_minimo" });
    await env.DB.prepare("DELETE FROM configuracoes WHERE chave = 'pedido_minimo_centavos'").run();
  });
});

describe("regras do pedido", () => {
  it("recusa produto pausado, opção obrigatória faltando e opção de outro produto", async () => {
    await env.DB.prepare("UPDATE produtos SET disponivel = 0 WHERE id = 13").run();
    const pausado = await enviar(
      pedidoBase({ itens: [{ produtoId: 13, opcaoIds: [], observacao: "", quantidade: 1 }] }),
    );
    expect(pausado.status).toBe(422);
    expect(await pausado.json()).toMatchObject({ erro: "produto_indisponivel" });
    await env.DB.prepare("UPDATE produtos SET disponivel = 1 WHERE id = 13").run();

    const semTamanho = await enviar(
      pedidoBase({ itens: [{ produtoId: 8, opcaoIds: [], observacao: "", quantidade: 1 }] }),
    );
    expect(await semTamanho.json()).toMatchObject({ erro: "opcoes_invalidas" });

    const opcaoAlheia = await enviar(
      pedidoBase({ itens: [{ produtoId: 13, opcaoIds: [1], observacao: "", quantidade: 1 }] }),
    );
    expect(await opcaoAlheia.json()).toMatchObject({ erro: "opcoes_invalidas" });
  });

  it("valida dados do cliente com mensagens claras", async () => {
    const telefone = await enviar(pedidoBase({ telefone: "123" }));
    expect(telefone.status).toBe(400);
    expect(await telefone.json()).toMatchObject({ mensagem: "Informe um telefone com DDD." });

    expect((await enviar(pedidoBase({ nome: " " }))).status).toBe(400);
    expect((await enviar(pedidoBase({ tipo: "entrega", endereco: "Rua A, 1" }))).status).toBe(400);
    const zonaInexistente = await enviar(
      pedidoBase({ tipo: "entrega", zonaId: 999, endereco: "Rua A, 10" }),
    );
    expect(await zonaInexistente.json()).toMatchObject({ erro: "zona_invalida" });

    const muitos = Array.from({ length: 31 }, () => ({
      produtoId: 13,
      opcaoIds: [],
      observacao: "",
      quantidade: 1,
    }));
    expect((await enviar(pedidoBase({ itens: muitos }))).status).toBe(400);
    expect(
      (
        await enviar(
          pedidoBase({ itens: [{ produtoId: 13, opcaoIds: [], observacao: "", quantidade: 0 }] }),
        )
      ).status,
    ).toBe(400);
  });

  it("pedido de mesa pelo QR Code: mesa ativa aceita, token desconhecido recusado", async () => {
    const mesa = await enviar(
      pedidoBase({ tipo: "mesa", mesaToken: TOKEN_MESA, nome: "", telefone: "" }),
    );
    expect(mesa.status).toBe(201);
    expect(await mesa.json()).toMatchObject({ tipo: "mesa", mesaNumero: 7 });

    const desconhecida = await enviar(
      pedidoBase({ tipo: "mesa", mesaToken: "f".repeat(32), nome: "", telefone: "" }),
    );
    expect(await desconhecida.json()).toMatchObject({ erro: "mesa_invalida" });

    const consulta = await exports.default.fetch(`${ORIGEM}/api/mesas/${TOKEN_MESA}`);
    expect(await consulta.json()).toEqual({ numero: 7 });
    expect((await exports.default.fetch(`${ORIGEM}/api/mesas/nao-e-token`)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGEM}/api/mesas/${"a".repeat(32)}`)).status).toBe(404);
  });
});

describe("proteções do envio", () => {
  it("só aceita JSON do próprio site", async () => {
    expect((await enviar(pedidoBase(), { origem: null })).status).toBe(403);
    expect((await enviar(pedidoBase(), { origem: "https://golpe.exemplo" })).status).toBe(403);
    expect((await enviar(pedidoBase(), { tipoConteudo: "text/plain" })).status).toBe(415);
  });

  it("recusa corpo grande demais e JSON quebrado", async () => {
    expect((await enviar(null, { corpoBruto: "x".repeat(17 * 1024) })).status).toBe(413);
    expect((await enviar(null, { corpoBruto: "{nao é json" })).status).toBe(400);
  });

  it("sem verificação anti-robô válida, nada é gravado", async () => {
    const corpo = pedidoBase({ turnstileToken: "token-de-robo" });
    const resposta = await enviar(corpo);
    expect(resposta.status).toBe(403);
    const gravado = await consultar<{ n: number }>(
      "SELECT count(*) AS n FROM pedidos WHERE chave_idempotencia = ?",
      corpo.chaveIdempotencia,
    );
    expect(gravado?.n).toBe(0);
  });

  it("token anti-robô de outro site não vale", async () => {
    expect((await enviar(pedidoBase({ turnstileToken: TOKEN_OUTRO_SITE }))).status).toBe(403);
  });

  it("limita por rede e por telefone; na loja, pedido de mesa conta por mesa", async () => {
    const ip = "198.51.100.77";
    const porRede: number[] = [];
    for (let n = 0; n < 6; n++) porRede.push((await enviar(pedidoBase(), { ip })).status);
    expect(porRede.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(porRede[5]).toBe(429);

    // Mesmo IP esgotado (Wi-Fi da loja): a mesa tem a própria cota.
    const mesa = await enviar(
      pedidoBase({ tipo: "mesa", mesaToken: TOKEN_MESA, nome: "", telefone: "" }),
      { ip },
    );
    expect(mesa.status).toBe(201);

    const telefone = "(19) 98888-7777";
    const porTelefone: number[] = [];
    for (let n = 0; n < 6; n++) porTelefone.push((await enviar(pedidoBase({ telefone }))).status);
    expect(porTelefone.at(-1)).toBe(429);
  });

  it("agrupa IPv6 pelo /64", () => {
    expect(chaveDeRede("2001:db8:abcd:12::1")).toBe("2001:db8:abcd:12::/64");
    expect(chaveDeRede("2001:DB8:abcd:0012:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:abcd:0012::/64");
    expect(chaveDeRede("203.0.113.9")).toBe("203.0.113.9");
    expect(chaveDeRede(null)).toBe("sem-ip");
  });
});

describe("limites de valor", () => {
  it("pedido acima do teto é recusado com mensagem, não com erro 500", async () => {
    await env.DB.prepare("UPDATE produtos SET preco_centavos = 1000000 WHERE id = 13").run();
    const resposta = await enviar(
      pedidoBase({ itens: [{ produtoId: 13, opcaoIds: [], observacao: "", quantidade: 2 }] }),
    );
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toMatchObject({ erro: "pedido_grande" });
    await env.DB.prepare("UPDATE produtos SET preco_centavos = NULL WHERE id = 13").run();
  });

  it("o banco recusa valores pela metade (subtotal sem total e vice-versa)", async () => {
    const meioPreenchido = env.DB.prepare(
      "INSERT INTO pedidos (codigo, tipo, cliente_telefone, subtotal_centavos) VALUES ('MEIOAA', 'retirada', '5519999990000', 100)",
    ).run();
    await expect(meioPreenchido).rejects.toThrow();
  });
});

describe("LGPD", () => {
  it("apaga os dados pessoais de pedidos com mais de 90 dias e mantém os recentes", async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO pedidos (id, codigo, tipo, cliente_nome, cliente_telefone, data_desejada, criado_em) VALUES (9901, 'ANTIGO', 'retirada', 'Fulana', '5519999990000', 'aniversário da Fulana', '2026-01-01T10:00:00.000Z')",
      ),
      env.DB.prepare(
        "INSERT INTO pedido_itens (pedido_id, nome_produto, quantidade, observacao) VALUES (9901, 'Pudim', 1, 'Para a Fulana')",
      ),
      env.DB.prepare(
        "INSERT INTO pedidos (id, codigo, tipo, cliente_nome, cliente_telefone, criado_em) VALUES (9902, 'RECENT', 'retirada', 'Beltrana', '5519999990001', '2026-12-01T10:00:00.000Z')",
      ),
    ]);
    const anonimizados = await anonimizarPedidosAntigos(
      criarDb(env.DB),
      new Date("2026-12-10T12:00:00.000Z"),
    );
    expect(anonimizados).toBe(1);

    const antigo = await consultar<Record<string, unknown>>(
      "SELECT cliente_nome, cliente_telefone, data_desejada, anonimizado_em FROM pedidos WHERE id = 9901",
    );
    expect(antigo?.cliente_nome).toBeNull();
    expect(antigo?.data_desejada).toBeNull();
    expect(antigo?.cliente_telefone).toBeNull();
    expect(antigo?.anonimizado_em).not.toBeNull();
    const item = await consultar<{ observacao: string | null }>(
      "SELECT observacao FROM pedido_itens WHERE pedido_id = 9901",
    );
    expect(item?.observacao).toBeNull();
    const recente = await consultar<{ cliente_nome: string }>(
      "SELECT cliente_nome FROM pedidos WHERE id = 9902",
    );
    expect(recente?.cliente_nome).toBe("Beltrana");
  });
});
