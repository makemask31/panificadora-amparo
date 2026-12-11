import { CABECALHOS_SEGURANCA, cardapioSchema } from "@amparo/shared";
import { env, exports } from "cloudflare:workers";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const PRODUCAO = "https://cardapio.exemplo.com.br";
const LOCAL = "http://localhost:8787";

function pedir(caminho: string, init?: RequestInit, base = PRODUCAO) {
  return exports.default.fetch(new Request(base + caminho, { redirect: "manual", ...init }));
}

async function lerCardapio() {
  const resposta = await pedir("/api/cardapio");
  expect(resposta.status).toBe(200);
  return cardapioSchema.parse(await resposta.json());
}

function conferirCabecalhos(resposta: Response) {
  for (const [nome, valor] of Object.entries(CABECALHOS_SEGURANCA)) {
    expect(resposta.headers.get(nome), nome).toBe(valor);
  }
  expect(resposta.headers.get("Access-Control-Allow-Origin")).toBeNull();
}

describe("API pública", () => {
  it("responde a verificação de saúde", async () => {
    const resposta = await pedir("/api/saude");
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ ok: true });
  });

  it("devolve o cardápio da proposta: 6 categorias e 26 produtos, sem preço inventado", async () => {
    const cardapio = await lerCardapio();
    expect(cardapio.categorias.map((c) => c.slug)).toEqual([
      "destaques",
      "bolos",
      "doces-e-sobremesas",
      "salgados",
      "paes",
      "biscoitos",
    ]);
    const todos = cardapio.categorias.flatMap((c) => c.produtos);
    expect(todos).toHaveLength(26);
    expect(todos.every((p) => p.precoCentavos === null)).toBe(true);
    expect(cardapio.categorias[0]?.exibicao).toBe("carrossel");
  });

  it("deixa o cardápio em cache curto e público", async () => {
    const resposta = await pedir("/api/cardapio");
    expect(resposta.headers.get("Cache-Control")).toBe("public, max-age=30");
  });

  it("liga as opções de encomenda da proposta aos produtos certos", async () => {
    const todos = (await lerCardapio()).categorias.flatMap((c) => c.produtos);
    const porNome = (nome: string) => todos.find((p) => p.nome === nome);

    const bolo = porNome("Bolo confeitado");
    expect(bolo?.grupos.map((g) => g.nome)).toEqual(["Tamanho"]);
    expect(bolo?.grupos[0]?.opcoes.map((o) => o.nome)).toEqual([
      "Pequeno",
      "Médio",
      "Grande",
      "Sob medida (a combinar)",
    ]);
    expect(porNome("Morango do amor")?.grupos.map((g) => g.nome)).toEqual(["Embalagem"]);
    expect(porNome("Pudim")?.grupos.map((g) => g.nome)).toEqual(["Porção"]);
    expect(porNome("Brownie")?.grupos).toEqual([]);
    expect(porNome("Pizza")?.foto).toBeNull();
  });

  it("tira do cardápio produtos em pausa ou excluídos", async () => {
    const pausar = env.DB.prepare("UPDATE produtos SET disponivel = 0 WHERE nome = ?").bind(
      "Pudim",
    );
    const excluir = env.DB.prepare(
      "UPDATE produtos SET excluido_em = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE nome = ?",
    ).bind("Brownie");
    await env.DB.batch([pausar, excluir]);
    try {
      const nomes = (await lerCardapio()).categorias.flatMap((c) => c.produtos.map((p) => p.nome));
      expect(nomes).not.toContain("Pudim");
      expect(nomes).not.toContain("Brownie");
      expect(nomes).toHaveLength(24);
    } finally {
      await env.DB.prepare(
        "UPDATE produtos SET disponivel = 1, excluido_em = NULL WHERE nome IN ('Pudim', 'Brownie')",
      ).run();
    }
  });

  it("responde 404 em JSON, com cabeçalhos, para rotas e métodos inexistentes", async () => {
    const naoExiste = await pedir("/api/nao-existe");
    expect(naoExiste.status).toBe(404);
    expect(await naoExiste.json()).toEqual({ erro: "nao_encontrado" });
    conferirCabecalhos(naoExiste);
    expect((await pedir("/api/cardapio", { method: "POST" })).status).toBe(404);
  });
});

describe("cabeçalhos de segurança", () => {
  it("vão em toda resposta da API, iguais à fonte única", async () => {
    const resposta = await pedir("/api/saude");
    conferirCabecalhos(resposta);
    expect(resposta.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
});

describe("painel (Cloudflare Access)", () => {
  it("nega a API do painel sem token, sem guardar em cache", async () => {
    const resposta = await pedir("/api/admin/eu");
    expect(resposta.status).toBe(403);
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
    expect(await resposta.json()).toEqual({ erro: "acesso_negado" });
  });

  it("nega token malformado ou sem assinatura", async () => {
    for (const token of ["nao-e-um-jwt", "eyJhbGciOiJub25lIn0.eyJlbWFpbCI6ImFAYi5jb20ifQ."]) {
      const resposta = await pedir("/api/admin/eu", {
        headers: { "Cf-Access-Jwt-Assertion": token },
      });
      expect(resposta.status).toBe(403);
    }
  });

  it("nega as páginas do /admin sem token", async () => {
    for (const caminho of ["/admin", "/admin/", "/admin/index.html"]) {
      const resposta = await pedir(caminho);
      expect(resposta.status, caminho).toBe(403);
      expect(resposta.headers.get("Cache-Control")).toBe("no-store");
      conferirCabecalhos(resposta);
    }
  });

  it("o atalho de desenvolvimento só funciona em localhost", async () => {
    const local = await pedir("/api/admin/eu", undefined, LOCAL);
    expect(local.status).toBe(200);
    expect(local.headers.get("Cache-Control")).toBe("no-store");
    expect(await local.json()).toEqual({ email: "dev@localhost", papel: "dono" });

    // Mesmo com DEV_ADMIN_BYPASS=1, um host público continua bloqueado.
    expect((await pedir("/api/admin/eu")).status).toBe(403);
  });

  it("entrega o painel certo e não confunde arquivo inexistente com o cardápio", async () => {
    const redireciona = await pedir("/admin", undefined, LOCAL);
    expect(redireciona.status).toBe(308);
    expect(redireciona.headers.get("Location")).toMatch(/\/admin\/$/);

    const pagina = await pedir("/admin/", undefined, LOCAL);
    expect(pagina.status).toBe(200);
    expect(await pagina.text()).toContain("Painel · Panificadora Amparo");
    expect(pagina.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const sumido = await pedir("/admin/assets/nao-existe.js", undefined, LOCAL);
    expect(sumido.status).toBe(404);
  });
});

describe("painel com token do Access (chaves simuladas)", () => {
  const DOMINIO = "teste.cloudflareaccess.com";
  const AUD = "aud-de-teste";
  const KID = "chave-teste";
  type ChavePrivada = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
  let chaveDoAccess: ChavePrivada;
  let chaveDeOutro: ChavePrivada;

  beforeAll(async () => {
    const par = await generateKeyPair("RS256", { extractable: true });
    chaveDoAccess = par.privateKey;
    chaveDeOutro = (await generateKeyPair("RS256")).privateKey;
    const publica: JWK = { ...(await exportJWK(par.publicKey)), kid: KID, alg: "RS256" };

    const fetchOriginal = globalThis.fetch.bind(globalThis);
    vi.spyOn(globalThis, "fetch").mockImplementation((entrada, init) => {
      const url = new Request(entrada, init).url;
      if (url === `https://${DOMINIO}/cdn-cgi/access/certs`) {
        return Promise.resolve(Response.json({ keys: [publica] }));
      }
      return fetchOriginal(entrada, init);
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  interface Opcoes {
    aud?: string;
    iss?: string;
    exp?: number;
    chave?: ChavePrivada;
    email?: string | null;
  }

  async function token(opcoes: Opcoes = {}) {
    const agora = Math.floor(Date.now() / 1000);
    const email = opcoes.email === undefined ? "Dono@Exemplo.com" : opcoes.email;
    return new SignJWT(email === null ? {} : { email })
      .setProtectedHeader({ alg: "RS256", kid: KID })
      .setIssuer(opcoes.iss ?? `https://${DOMINIO}`)
      .setAudience(opcoes.aud ?? AUD)
      .setIssuedAt(agora)
      .setExpirationTime(opcoes.exp ?? agora + 300)
      .sign(opcoes.chave ?? chaveDoAccess);
  }

  const comToken = async (jwt: string) =>
    pedir("/api/admin/eu", { headers: { "Cf-Access-Jwt-Assertion": jwt } });

  it("token válido mas e-mail fora da lista do painel não entra", async () => {
    const resposta = await comToken(await token({ email: "estranho@exemplo.com" }));
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toMatchObject({ erro: "sem_permissao" });
  });

  it("aceita token válido, usa o e-mail em minúsculas e aplica o papel", async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO usuarios_admin (email, papel) VALUES ('dono@exemplo.com', 'dono'), ('cozinha@exemplo.com', 'cozinha')",
      ),
    ]);
    const resposta = await comToken(await token());
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ email: "dono@exemplo.com", papel: "dono" });

    // A cozinha vê pedidos, mas não mexe no catálogo.
    const cozinha = await token({ email: "Cozinha@Exemplo.com" });
    const comCozinha = (caminho: string) =>
      pedir(caminho, { headers: { "Cf-Access-Jwt-Assertion": cozinha } });
    expect((await comCozinha("/api/admin/pedidos")).status).toBe(200);
    expect((await comCozinha("/api/admin/catalogo")).status).toBe(403);

    // Desativado perde o acesso na hora.
    await env.DB.prepare(
      "UPDATE usuarios_admin SET ativo = 0 WHERE email = 'cozinha@exemplo.com'",
    ).run();
    expect((await comCozinha("/api/admin/pedidos")).status).toBe(403);
    await env.DB.prepare("DELETE FROM usuarios_admin").run();
  });

  it("recusa audience, emissor, validade, chave ou e-mail errados", async () => {
    const agora = Math.floor(Date.now() / 1000);
    const casos: [string, Opcoes][] = [
      ["audience de outra aplicação", { aud: "outra-aplicacao" }],
      ["emissor de outra equipe", { iss: "https://outra.cloudflareaccess.com" }],
      ["token vencido", { exp: agora - 120 }],
      ["assinado por outra chave", { chave: chaveDeOutro }],
      ["sem e-mail", { email: null }],
    ];
    for (const [nome, opcoes] of casos) {
      expect((await comToken(await token(opcoes))).status, nome).toBe(403);
    }
  });

  it("recusa troca de algoritmo (HS256 com segredo)", async () => {
    const hs = await new SignJWT({ email: "a@b.com" })
      .setProtectedHeader({ alg: "HS256", kid: KID })
      .setIssuer(`https://${DOMINIO}`)
      .setAudience(AUD)
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode("segredo-qualquer-de-32-bytes!!!!"));
    expect((await comToken(hs)).status).toBe(403);
  });
});

describe("arquivos com hash (/assets)", () => {
  it("arquivo inexistente vira 404 sem cache, nunca o HTML do cardápio", async () => {
    const resposta = await pedir("/assets/nao-existe-123.js", {
      headers: { "Sec-Fetch-Dest": "script", "Sec-Fetch-Mode": "no-cors" },
    });
    expect(resposta.status).toBe(404);
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
    expect(resposta.headers.get("Content-Type")).not.toContain("text/html");
  });
});

describe("loja e Direto do forno", () => {
  it("sem número configurado, o WhatsApp vem nulo (nada de número inventado)", async () => {
    const cardapio = await lerCardapio();
    expect(cardapio.loja.whatsapp).toBeNull();
    expect(cardapio.reels).toEqual([]);
  });

  it("só publica WhatsApp em formato válido", async () => {
    const salvar = (valor: string) =>
      env.DB.prepare(
        "INSERT INTO configuracoes (chave, valor) VALUES ('whatsapp', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
      )
        .bind(valor)
        .run();
    try {
      await salvar("+55 (19) 99999-0000");
      expect((await lerCardapio()).loja.whatsapp).toBe("5519999990000");
      await salvar("123");
      expect((await lerCardapio()).loja.whatsapp).toBeNull();
    } finally {
      await env.DB.prepare("DELETE FROM configuracoes WHERE chave = 'whatsapp'").run();
    }
  });

  it("lista vídeos ativos e tira o vínculo de produto em pausa", async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO reels (id, titulo, video, produto_id, ordem) VALUES (901, 'Teste A', '/media/reels/a.mp4', 1, 1), (902, 'Teste B', '/media/reels/b.mp4', 11, 2), (903, 'Inativo', '/media/reels/c.mp4', NULL, 3)",
      ),
      env.DB.prepare("UPDATE reels SET ativo = 0 WHERE id = 903"),
      env.DB.prepare("UPDATE produtos SET disponivel = 0 WHERE id = 11"),
    ]);
    try {
      const { reels } = await lerCardapio();
      expect(reels.map((r) => [r.titulo, r.produtoId])).toEqual([
        ["Teste A", 1],
        ["Teste B", null],
      ]);
    } finally {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM reels WHERE id IN (901, 902, 903)"),
        env.DB.prepare("UPDATE produtos SET disponivel = 1 WHERE id = 11"),
      ]);
    }
  });
});

describe("banco", () => {
  it("rejeita dados fora das regras (CHECK e chave estrangeira)", async () => {
    const invalidos = [
      "INSERT INTO produtos (categoria_id, nome, preco_centavos) VALUES (2, 'Teste', -1)",
      "INSERT INTO produtos (categoria_id, nome) VALUES (999, 'Teste')",
      "INSERT INTO produtos (categoria_id, nome, foto) VALUES (2, 'Teste', 'https://exemplo.com/x.webp')",
      "INSERT INTO produtos (categoria_id, nome, foto) VALUES (2, 'Teste', '/img/../segredo.webp')",
    ];
    for (const sql of invalidos) {
      await expect(env.DB.prepare(sql).run(), sql).rejects.toThrow();
    }
  });

  it("atualiza atualizado_em sozinho em todo UPDATE", async () => {
    await env.DB.prepare(
      "UPDATE produtos SET atualizado_em = '2000-01-01T00:00:00.000Z' WHERE id = 13",
    ).run();
    await env.DB.prepare("UPDATE produtos SET ordem = ordem WHERE id = 13").run();
    const linha = await env.DB.prepare("SELECT atualizado_em FROM produtos WHERE id = 13").first<{
      atualizado_em: string;
    }>();
    expect(linha?.atualizado_em).not.toBe("2000-01-01T00:00:00.000Z");
  });
});
