import { cardapioSchema, type MesaAdmin, type ProdutoAdmin } from "@amparo/shared";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// Painel em localhost: o atalho de desenvolvimento entra como "dono".
const LOCAL = "http://localhost:8787";

function chamar(metodo: string, caminho: string, corpo?: unknown, headers: HeadersInit = {}) {
  const cabecalhos = new Headers(headers);
  if (!cabecalhos.has("Origin")) cabecalhos.set("Origin", LOCAL);
  const init: RequestInit = { method: metodo, headers: cabecalhos };
  if (corpo instanceof Uint8Array) init.body = corpo;
  else if (corpo !== undefined) {
    init.body = JSON.stringify(corpo);
    cabecalhos.set("Content-Type", "application/json");
  }
  return exports.default.fetch(new Request(LOCAL + caminho, init));
}

async function catalogo() {
  const resposta = await chamar("GET", "/api/admin/catalogo");
  expect(resposta.status).toBe(200);
  return resposta.json<{
    produtos: ProdutoAdmin[];
    categorias: unknown[];
    grupos: { id: number; opcoes: { id: number; acrescimoCentavos: number }[] }[];
    mesas: MesaAdmin[];
    zonas: { id: number; bairro: string }[];
    config: { whatsapp: string | null };
  }>();
}

async function publico() {
  const resposta = await exports.default.fetch(`${LOCAL}/api/cardapio`);
  return cardapioSchema.parse(await resposta.json());
}

const auditorias = async () =>
  (await env.DB.prepare("SELECT count(*) AS n FROM auditoria_admin").first<{ n: number }>())?.n ??
  0;

const produtoNovo = {
  categoriaId: 2,
  nome: "Bolo de teste do painel",
  descricao: "Criado pelo teste automatizado.",
  composicao: "",
  medida: "sob encomenda",
  precoCentavos: 4500,
  foto: null,
  sobEncomenda: true,
  disponivel: true,
  ordem: 99,
  grupoIds: [1],
};

describe("painel: produtos e preços", () => {
  it("carrega o catálogo completo da proposta", async () => {
    const dados = await catalogo();
    expect(dados.categorias).toHaveLength(6);
    expect(dados.produtos).toHaveLength(26);
    expect(dados.grupos.map((g) => g.id)).toEqual([1, 2, 3]);
    expect(dados.config).toEqual({ whatsapp: null, pedidoMinimoCentavos: null });
  });

  it("cria, altera preço, pausa e exclui produto, refletindo no cardápio e na auditoria", async () => {
    const antes = await auditorias();
    const criado = await chamar("POST", "/api/admin/produtos", produtoNovo);
    expect(criado.status).toBe(201);
    const produto = await criado.json<ProdutoAdmin>();
    expect(produto).toMatchObject({ precoCentavos: 4500, grupoIds: [1], composicao: null });

    const noCardapio = (await publico()).categorias
      .flatMap((c) => c.produtos)
      .find((p) => p.id === produto.id);
    expect(noCardapio?.precoCentavos).toBe(4500);

    const alterado = await chamar("PATCH", `/api/admin/produtos/${String(produto.id)}`, {
      precoCentavos: 5200,
      disponivel: false,
    });
    expect(await alterado.json()).toMatchObject({ precoCentavos: 5200, disponivel: false });
    const pausado = (await publico()).categorias
      .flatMap((c) => c.produtos)
      .some((p) => p.id === produto.id);
    expect(pausado).toBe(false);

    expect((await chamar("DELETE", `/api/admin/produtos/${String(produto.id)}`)).status).toBe(200);
    expect((await catalogo()).produtos.some((p) => p.id === produto.id)).toBe(false);
    expect(await auditorias()).toBe(antes + 3);
  });

  it("recusa produto com dados inválidos ou campos a mais", async () => {
    expect(
      (await chamar("POST", "/api/admin/produtos", { ...produtoNovo, categoriaId: 999 })).status,
    ).toBe(422);
    expect(
      (await chamar("POST", "/api/admin/produtos", { ...produtoNovo, nome: " " })).status,
    ).toBe(400);
    expect(
      (await chamar("POST", "/api/admin/produtos", { ...produtoNovo, precoCentavos: -1 })).status,
    ).toBe(400);
    expect(
      (await chamar("POST", "/api/admin/produtos", { ...produtoNovo, admin: true })).status,
    ).toBe(400);
    expect(
      (await chamar("POST", "/api/admin/produtos", { ...produtoNovo, foto: "https://x.com/a.png" }))
        .status,
    ).toBe(400);
    expect((await chamar("PATCH", "/api/admin/produtos/99999", { nome: "x" })).status).toBe(404);
  });

  it("altera o acréscimo de uma opção (ex.: tamanho grande)", async () => {
    const resposta = await chamar("PATCH", "/api/admin/opcoes/3", { acrescimoCentavos: 1500 });
    expect(resposta.status).toBe(200);
    const grande = (await catalogo()).grupos[0]?.opcoes.find((o) => o.id === 3);
    expect(grande?.acrescimoCentavos).toBe(1500);
    await chamar("PATCH", "/api/admin/opcoes/3", { acrescimoCentavos: 0 });
  });
});

describe("painel: entrega, configurações e mesas", () => {
  it("cadastra bairro com taxa, recusa repetido, desativa e exclui", async () => {
    const bairro = { bairro: "Bairro do Painel", taxaCentavos: 800, ativa: true, ordem: 1 };
    expect((await chamar("POST", "/api/admin/zonas", bairro)).status).toBe(201);
    expect((await publico()).zonasEntrega.map((z) => z.bairro)).toContain("Bairro do Painel");
    expect((await chamar("POST", "/api/admin/zonas", bairro)).status).toBe(409);

    const id = (await catalogo()).zonas.find((z) => z.bairro === "Bairro do Painel")?.id ?? 0;
    await chamar("PATCH", `/api/admin/zonas/${String(id)}`, { ...bairro, ativa: false });
    expect((await publico()).zonasEntrega).toEqual([]);
    expect((await chamar("DELETE", `/api/admin/zonas/${String(id)}`)).status).toBe(200);
  });

  it("salva WhatsApp e pedido mínimo só em formato válido", async () => {
    expect(
      (await chamar("PUT", "/api/admin/config", { whatsapp: "19999", pedidoMinimoCentavos: null }))
        .status,
    ).toBe(400);
    const ok = await chamar("PUT", "/api/admin/config", {
      whatsapp: "5519999990000",
      pedidoMinimoCentavos: 3000,
    });
    expect(ok.status).toBe(200);
    expect((await publico()).loja).toMatchObject({
      whatsapp: "5519999990000",
      pedidoMinimoCentavos: 3000,
    });
    await chamar("PUT", "/api/admin/config", { whatsapp: null, pedidoMinimoCentavos: null });
    expect((await publico()).loja.whatsapp).toBeNull();
  });

  it("cria mesa com QR aleatório; gerar QR novo invalida o antigo", async () => {
    expect((await chamar("POST", "/api/admin/mesas", { numero: 12 })).status).toBe(201);
    expect((await chamar("POST", "/api/admin/mesas", { numero: 12 })).status).toBe(409);
    const mesa = (await catalogo()).mesas.find((m) => m.numero === 12);
    expect(mesa?.token).toMatch(/^[0-9a-f]{32}$/);
    const tokenAntigo = mesa?.token ?? "";

    await chamar("PATCH", `/api/admin/mesas/${String(mesa?.id)}`, { novoToken: true });
    const tokenNovo = (await catalogo()).mesas.find((m) => m.numero === 12)?.token ?? "";
    expect(tokenNovo).not.toBe(tokenAntigo);
    expect((await exports.default.fetch(`${LOCAL}/api/mesas/${tokenAntigo}`)).status).toBe(404);
    expect((await exports.default.fetch(`${LOCAL}/api/mesas/${tokenNovo}`)).status).toBe(200);

    await chamar("PATCH", `/api/admin/mesas/${String(mesa?.id)}`, { ativa: false });
    expect((await exports.default.fetch(`${LOCAL}/api/mesas/${tokenNovo}`)).status).toBe(404);
    const auditoria = await env.DB.prepare(
      "SELECT depois_json FROM auditoria_admin WHERE entidade = 'mesa' ORDER BY id DESC LIMIT 1",
    ).first<{ depois_json: string }>();
    expect(auditoria?.depois_json).not.toContain(tokenNovo);
    expect((await chamar("DELETE", `/api/admin/mesas/${String(mesa?.id)}`)).status).toBe(200);
  });
});

describe("painel: pedidos", () => {
  it("anda com o status, recusa pulo e avisa quando outra tela já mudou", async () => {
    await env.DB.prepare(
      "INSERT INTO pedidos (id, codigo, tipo, cliente_nome, cliente_telefone) VALUES (7001, 'PAINEL', 'retirada', 'Teste', '5519999990000')",
    ).run();
    const abertos = await (await chamar("GET", "/api/admin/pedidos")).json<{ id: number }[]>();
    expect(abertos.map((p) => p.id)).toContain(7001);

    const andar = (de: string, para: string) =>
      chamar("PATCH", "/api/admin/pedidos/7001/status", { de, para });
    expect((await andar("novo", "preparo")).status).toBe(200);
    expect((await andar("novo", "preparo")).status).toBe(409);
    expect((await andar("preparo", "novo")).status).toBe(422);
    expect((await andar("preparo", "pronto")).status).toBe(200);
    expect((await andar("pronto", "entregue")).status).toBe(200);

    const depois = await (await chamar("GET", "/api/admin/pedidos")).json<{ id: number }[]>();
    expect(depois.map((p) => p.id)).not.toContain(7001);
    const todos = await (
      await chamar("GET", "/api/admin/pedidos?filtro=todos")
    ).json<{ id: number }[]>();
    expect(todos.map((p) => p.id)).toContain(7001);
    await env.DB.prepare("DELETE FROM pedidos WHERE id = 7001").run();
  });
});

describe("painel: proteções", () => {
  it("alteração só do próprio site (CSRF)", async () => {
    expect(
      (await chamar("POST", "/api/admin/zonas", {}, { Origin: "https://golpe.exemplo" })).status,
    ).toBe(403);
    const semOrigem = await exports.default.fetch(
      new Request(`${LOCAL}/api/admin/zonas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    expect(semOrigem.status).toBe(403);
  });
});

describe("painel: fotos, vídeos e legendas (R2)", () => {
  const webp = new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    0x10,
    0,
    0,
    0,
    ...new TextEncoder().encode("WEBPVP8 "),
    ...new Uint8Array(32),
  ]);
  const mp4 = new Uint8Array([
    0,
    0,
    0,
    0x18,
    ...new TextEncoder().encode("ftypmp42"),
    ...new Uint8Array(200),
  ]);

  it("aceita foto válida e serve com cache longo", async () => {
    const envio = await chamar("POST", "/api/admin/midia", webp, { "Content-Type": "image/webp" });
    expect(envio.status).toBe(201);
    const { caminho } = await envio.json<{ caminho: string }>();
    expect(caminho).toMatch(/^\/media\/fotos\/[a-f0-9-]{36}\.webp$/);

    const arquivo = await exports.default.fetch(LOCAL + caminho);
    expect(arquivo.status).toBe(200);
    expect(arquivo.headers.get("Content-Type")).toBe("image/webp");
    expect(arquivo.headers.get("Cache-Control")).toContain("immutable");
    expect(arquivo.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("recusa arquivo disfarçado, tipo não aceito e caminho fora do padrão", async () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(
      (await chamar("POST", "/api/admin/midia", html, { "Content-Type": "image/png" })).status,
    ).toBe(422);
    expect(
      (await chamar("POST", "/api/admin/midia", html, { "Content-Type": "text/html" })).status,
    ).toBe(415);
    expect((await exports.default.fetch(`${LOCAL}/media/fotos/../../segredo.webp`)).status).toBe(
      404,
    );
    expect((await exports.default.fetch(`${LOCAL}/media/fotos/nao-existe.webp`)).status).toBe(404);
  });

  it("vídeo responde a pedido parcial (Range), como o iPhone faz", async () => {
    const envio = await chamar("POST", "/api/admin/midia", mp4, { "Content-Type": "video/mp4" });
    const { caminho } = await envio.json<{ caminho: string }>();
    const parcial = await exports.default.fetch(
      new Request(LOCAL + caminho, { headers: { Range: "bytes=0-9" } }),
    );
    expect(parcial.status).toBe(206);
    expect(parcial.headers.get("Content-Range")).toBe(`bytes 0-9/${String(mp4.byteLength)}`);
    expect((await parcial.arrayBuffer()).byteLength).toBe(10);
  });

  it("Reel com legenda aparece no cardápio com a legenda", async () => {
    const video = await (
      await chamar("POST", "/api/admin/midia", mp4, { "Content-Type": "video/mp4" })
    ).json<{ caminho: string }>();
    const vtt = new TextEncoder().encode(
      "WEBVTT\n\n00:00.000 --> 00:02.000\nBolo saindo do forno\n",
    );
    const legenda = await (
      await chamar("POST", "/api/admin/midia", vtt, { "Content-Type": "text/vtt" })
    ).json<{ caminho: string }>();
    expect(legenda.caminho).toMatch(/^\/media\/legendas\/.+\.vtt$/);

    const criado = await chamar("POST", "/api/admin/reels", {
      titulo: "Direto do forno de teste",
      video: video.caminho,
      poster: null,
      legenda: legenda.caminho,
      produtoId: 8,
      ordem: 1,
      ativo: true,
    });
    expect(criado.status).toBe(201);
    const { reels } = await publico();
    expect(reels[0]).toMatchObject({
      titulo: "Direto do forno de teste",
      legenda: legenda.caminho,
      produtoId: 8,
    });
    const { id } = await criado.json<{ id: number }>();
    expect((await chamar("DELETE", `/api/admin/reels/${String(id)}`)).status).toBe(200);
    expect((await publico()).reels).toEqual([]);
  });
});

describe("cozinha: impressão da comanda", () => {
  it("a 1ª via sai numa tela só, mesmo com duas abertas; reimpressão é registrada", async () => {
    await env.DB.prepare(
      "INSERT INTO pedidos (id, codigo, tipo, cliente_nome, cliente_telefone) VALUES (7101, 'COMAND', 'retirada', 'Teste', '5519999990000')",
    ).run();
    const imprimir = (reimpressao: boolean) =>
      chamar("POST", "/api/admin/pedidos/7101/impressao", { reimpressao }).then((r) =>
        r.json<{ imprimir: boolean }>(),
      );

    const antes = await chamar("POST", "/api/admin/pedidos/7101/impressao", { reimpressao: true });
    expect(antes.status).toBe(409);
    const [a, b] = await Promise.all([imprimir(false), imprimir(false)]);
    expect([a.imprimir, b.imprimir].sort()).toEqual([false, true]);
    expect((await imprimir(false)).imprimir).toBe(false);
    expect((await imprimir(true)).imprimir).toBe(true);

    const lista = await (
      await chamar("GET", "/api/admin/pedidos")
    ).json<{ id: number; impressoEm: string | null }[]>();
    expect(lista.find((p) => p.id === 7101)?.impressoEm).not.toBeNull();
    const registros = await env.DB.prepare(
      "SELECT count(*) AS n FROM auditoria_admin WHERE acao = 'imprimir' AND entidade_id = '7101'",
    ).first<{ n: number }>();
    expect(registros?.n).toBe(2);
    expect(
      (await chamar("POST", "/api/admin/pedidos/99999/impressao", { reimpressao: false })).status,
    ).toBe(404);
    await env.DB.prepare("DELETE FROM pedidos WHERE id = 7101").run();
  });
});
