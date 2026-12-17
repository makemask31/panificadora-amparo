import type { Conta, PedidoCliente } from "@amparo/shared";
import { env, exports } from "cloudflare:workers";
import { SignJWT, exportJWK, generateKeyPair, type CryptoKey } from "jose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const ORIGEM = "https://cardapio.exemplo.com.br";
const CLIENT_ID = "123456789-teste.apps.googleusercontent.com";
const TOKEN_OK = "turnstile-ok";

let chavePrivada: CryptoKey;
let proximoIdToken = "";
let ultimoCorpoToken = new URLSearchParams();
let ipSeq = 0;
const novoIp = () => `198.51.100.${String(++ipSeq % 250)}`;

function requisitar(
  metodo: string,
  caminho: string,
  opcoes: { cookie?: string; corpo?: unknown; origem?: string | null } = {},
) {
  const headers = new Headers({ "CF-Connecting-IP": novoIp() });
  if (opcoes.cookie) headers.set("Cookie", opcoes.cookie);
  if (opcoes.origem !== null) headers.set("Origin", opcoes.origem ?? ORIGEM);
  const init: RequestInit = { method: metodo, headers, redirect: "manual" };
  if (opcoes.corpo !== undefined) {
    init.body = JSON.stringify(opcoes.corpo);
    headers.set("Content-Type", "application/json");
  }
  return exports.default.fetch(new Request(ORIGEM + caminho, init));
}

function cookieDe(resposta: Response, nome: string): string | null {
  for (const linha of resposta.headers.getSetCookie()) {
    const [par = ""] = linha.split(";");
    const [chave, ...valor] = par.split("=");
    if (chave === nome) return valor.join("=");
  }
  return null;
}

async function idToken(claims: Record<string, unknown>, sub = "google-sub-1") {
  return new SignJWT({
    email: "Cliente1@Exemplo.com",
    email_verified: true,
    name: "Cliente Um",
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "chave-teste" })
    .setIssuer("https://accounts.google.com")
    .setAudience(typeof claims.aud === "string" ? claims.aud : CLIENT_ID)
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(chavePrivada);
}

interface Ajuste {
  claims?: Record<string, unknown>;
  sub?: string;
  trocarState?: boolean;
  trocarNonce?: boolean;
}

/** Faz o caminho inteiro: /entrar → Google (simulado) → /google/retorno. */
async function entrar(ajuste: Ajuste = {}) {
  const ida = await requisitar("GET", "/api/conta/entrar");
  expect(ida.status).toBe(302);
  const destino = new URL(ida.headers.get("Location") ?? "");
  const login = cookieDe(ida, "__Host-amparo_login") ?? "";
  const nonce = login.split(".")[2] ?? "";
  proximoIdToken = await idToken(
    { nonce: ajuste.trocarNonce ? "outro-nonce-qualquer" : nonce, ...ajuste.claims },
    ajuste.sub,
  );
  const state = ajuste.trocarState ? "x".repeat(22) : (destino.searchParams.get("state") ?? "");
  const volta = await requisitar(
    "GET",
    `/api/conta/google/retorno?code=codigo-de-teste&state=${state}`,
    { cookie: `__Host-amparo_login=${login}` },
  );
  return { volta, sessao: cookieDe(volta, "__Host-amparo_sessao") };
}

async function sessaoDe(sub: string, email: string, nome = "Cliente") {
  const { sessao } = await entrar({ sub, claims: { email, name: nome } });
  return `__Host-amparo_sessao=${sessao ?? ""}`;
}

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  chavePrivada = privateKey;
  const jwk = { ...(await exportJWK(publicKey)), kid: "chave-teste", alg: "RS256", use: "sig" };

  const fetchOriginal = globalThis.fetch.bind(globalThis);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const requisicao = new Request(entrada, init);
    if (requisicao.url === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [jwk] });
    }
    if (requisicao.url === "https://oauth2.googleapis.com/token") {
      ultimoCorpoToken = new URLSearchParams(await requisicao.text());
      return Response.json({ id_token: proximoIdToken });
    }
    if (requisicao.url.includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
      return Response.json({
        success: true,
        hostname: "cardapio.exemplo.com.br",
        action: "pedido",
      });
    }
    return fetchOriginal(entrada, init);
  });
  await env.DB.prepare(
    "INSERT INTO zonas_entrega (id, bairro, taxa_centavos) VALUES (951, 'Centro de Teste', 500)",
  ).run();
});

afterAll(async () => {
  vi.restoreAllMocks();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM pedidos"),
    env.DB.prepare("DELETE FROM clientes"),
    env.DB.prepare("DELETE FROM zonas_entrega WHERE id = 951"),
  ]);
});

describe("login com Google", () => {
  it("cardápio avisa que o login está disponível", async () => {
    const resposta = await requisitar("GET", "/api/cardapio");
    const cardapio = await resposta.json<{ loja: { loginGoogle: boolean } }>();
    expect(cardapio.loja.loginGoogle).toBe(true);
  });

  it("vai para o Google com PKCE, state e nonce, e o cookie temporário é seguro", async () => {
    const ida = await requisitar("GET", "/api/conta/entrar");
    const destino = new URL(ida.headers.get("Location") ?? "");
    expect(destino.origin + destino.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(destino.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(destino.searchParams.get("redirect_uri")).toBe(`${ORIGEM}/api/conta/google/retorno`);
    expect(destino.searchParams.get("code_challenge_method")).toBe("S256");
    expect(destino.searchParams.get("scope")).toBe("openid email profile");
    const linha =
      ida.headers.getSetCookie().find((l) => l.startsWith("__Host-amparo_login=")) ?? "";
    expect(linha).toMatch(/HttpOnly/i);
    expect(linha).toMatch(/Secure/i);
    expect(linha).toMatch(/SameSite=Lax/i);
    expect(linha).toMatch(/Path=\//);
    expect(ida.headers.get("Cache-Control")).toBe("no-store");
  });

  it("volta do Google abre a sessão (só o hash fica no banco)", async () => {
    const { volta, sessao } = await entrar();
    expect(volta.status).toBe(303);
    expect(volta.headers.get("Location")).toBe("/?login=ok");
    expect(sessao).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(ultimoCorpoToken.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(ultimoCorpoToken.get("client_secret")).toBe("segredo-google-de-teste");

    const guardados = await env.DB.prepare("SELECT token_hash FROM sessoes_clientes").all<{
      token_hash: string;
    }>();
    expect(guardados.results.some((l) => l.token_hash === sessao)).toBe(false);
    const cliente = await env.DB.prepare(
      "SELECT email, nome FROM clientes WHERE google_sub = 'google-sub-1'",
    ).first();
    expect(cliente).toEqual({ email: "cliente1@exemplo.com", nome: "Cliente Um" });
  });

  it("recusa state trocado, nonce errado, e-mail não verificado, outro app e falta de cookie", async () => {
    const ajustes: Ajuste[] = [
      { trocarState: true },
      { trocarNonce: true },
      { claims: { email_verified: false } },
      { claims: { aud: "outro-app.apps.googleusercontent.com" } },
    ];
    for (const ajuste of ajustes) {
      const { volta, sessao } = await entrar(ajuste);
      expect(volta.headers.get("Location")).toBe("/?login=erro");
      expect(sessao).toBeNull();
    }
    const semCookie = await requisitar(
      "GET",
      `/api/conta/google/retorno?code=x&state=${"a".repeat(22)}`,
    );
    expect(semCookie.headers.get("Location")).toBe("/?login=erro");
    const cancelado = await requisitar("GET", "/api/conta/google/retorno?error=access_denied");
    expect(cancelado.headers.get("Location")).toBe("/?login=cancelado");
  });
});

describe("área do cliente", () => {
  let cookie = "";
  beforeAll(async () => {
    cookie = await sessaoDe("google-sub-area", "area@exemplo.com", "Ana Área");
  });

  it("sem sessão é 401; de outro site é 403; nada vai para cache", async () => {
    const sem = await requisitar("GET", "/api/conta");
    expect(sem.status).toBe(401);
    expect(sem.headers.get("Cache-Control")).toBe("no-store");
    const falsa = await requisitar("GET", "/api/conta", {
      cookie: `__Host-amparo_sessao=${"a".repeat(43)}`,
    });
    expect(falsa.status).toBe(401);
    const outroSite = await requisitar("PATCH", "/api/conta", {
      cookie,
      corpo: { nome: "X", telefone: "" },
      origem: "https://golpe.exemplo",
    });
    expect(outroSite.status).toBe(403);
  });

  it("lê e edita o perfil, com telefone validado", async () => {
    const conta = await (await requisitar("GET", "/api/conta", { cookie })).json<Conta>();
    expect(conta.cliente).toEqual({ nome: "Ana Área", email: "area@exemplo.com", telefone: null });

    const ruim = await requisitar("PATCH", "/api/conta", {
      cookie,
      corpo: { nome: "Ana", telefone: "123" },
    });
    expect(ruim.status).toBe(400);
    const sobra = await requisitar("PATCH", "/api/conta", {
      cookie,
      corpo: { nome: "Ana", telefone: "", extra: 1 },
    });
    expect(sobra.status).toBe(400);

    const ok = await requisitar("PATCH", "/api/conta", {
      cookie,
      corpo: { nome: "Ana Paula", telefone: "(19) 99876-5432" },
    });
    expect(ok.status).toBe(204);
    const depois = await (await requisitar("GET", "/api/conta", { cookie })).json<Conta>();
    expect(depois.cliente).toMatchObject({ nome: "Ana Paula", telefone: "5519998765432" });
  });

  it("endereços: cria, edita, limita a 5, recusa bairro inválido e endereço de outra pessoa", async () => {
    const novo = (apelido: string, zonaId: number | null = 951) => ({
      apelido,
      endereco: "Rua das Flores, 10",
      referencia: "",
      zonaId,
    });
    const criado = await requisitar("POST", "/api/conta/enderecos", {
      cookie,
      corpo: novo("Casa"),
    });
    expect(criado.status).toBe(200);
    const { id } = await criado.json<{ id: number }>();

    const longe = await requisitar("POST", "/api/conta/enderecos", {
      cookie,
      corpo: novo("Longe", 99999),
    });
    expect(longe.status).toBe(422);
    const editado = await requisitar("PATCH", `/api/conta/enderecos/${String(id)}`, {
      cookie,
      corpo: { ...novo("Casa nova"), referencia: "Portão azul" },
    });
    expect(editado.status).toBe(204);
    for (const apelido of ["Trabalho", "Mãe", "Avó", "Sítio"]) {
      const r = await requisitar("POST", "/api/conta/enderecos", {
        cookie,
        corpo: novo(apelido, null),
      });
      expect(r.status).toBe(200);
    }
    const sexto = await requisitar("POST", "/api/conta/enderecos", {
      cookie,
      corpo: novo("Sexto"),
    });
    expect(sexto.status).toBe(409);

    const conta = await (await requisitar("GET", "/api/conta", { cookie })).json<Conta>();
    expect(conta.enderecos).toHaveLength(5);
    expect(conta.enderecos[0]).toMatchObject({
      apelido: "Casa nova",
      referencia: "Portão azul",
      zonaId: 951,
    });

    // Outra pessoa não mexe no endereço da Ana.
    const cookieOutra = await sessaoDe("google-sub-outra", "outra@exemplo.com");
    const alheio = await requisitar("DELETE", `/api/conta/enderecos/${String(id)}`, {
      cookie: cookieOutra,
    });
    expect(alheio.status).toBe(404);
    const meu = await requisitar("DELETE", `/api/conta/enderecos/${String(id)}`, { cookie });
    expect(meu.status).toBe(204);
  });

  it("pedido feito logado aparece em 'meus pedidos', completa o perfil e a conta pode ser apagada", async () => {
    const cookiePedido = await sessaoDe("google-sub-pedido", "pedido@exemplo.com", "");
    const resposta = await exports.default.fetch(
      new Request(`${ORIGEM}/api/pedidos`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGEM,
          Cookie: cookiePedido,
          "CF-Connecting-IP": novoIp(),
        },
        body: JSON.stringify({
          chaveIdempotencia: crypto.randomUUID(),
          tipo: "retirada",
          nome: "Bruno Pedido",
          telefone: "(19) 98888-7777",
          endereco: "",
          referencia: "",
          quando: "",
          itens: [{ produtoId: 11, opcaoIds: [7], observacao: "sem açúcar", quantidade: 2 }],
          turnstileToken: TOKEN_OK,
        }),
      }),
    );
    expect(resposta.status).toBe(201);
    const { codigo } = await resposta.json<{ codigo: string }>();

    const meus = await (
      await requisitar("GET", "/api/conta/pedidos", { cookie: cookiePedido })
    ).json<PedidoCliente[]>();
    expect(meus).toHaveLength(1);
    expect(meus[0]).toMatchObject({ codigo, status: "novo", tipo: "retirada" });
    expect(meus[0]?.itens[0]).toMatchObject({
      produtoId: 11,
      quantidade: 2,
      observacao: "sem açúcar",
    });
    expect(meus[0]?.itens[0]?.opcoes).toHaveLength(1);

    const conta = await (
      await requisitar("GET", "/api/conta", { cookie: cookiePedido })
    ).json<Conta>();
    expect(conta.cliente).toMatchObject({ nome: "Bruno Pedido", telefone: "5519988887777" });

    // Ninguém mais vê esse pedido.
    expect(await (await requisitar("GET", "/api/conta/pedidos", { cookie })).json()).toEqual([]);

    // LGPD: com pedido em andamento, espera; depois de entregue, apaga tudo.
    const cedo = await requisitar("DELETE", "/api/conta", { cookie: cookiePedido });
    expect(cedo.status).toBe(409);
    await env.DB.prepare("UPDATE pedidos SET status = 'entregue' WHERE codigo = ?")
      .bind(codigo)
      .run();
    const apagar = await requisitar("DELETE", "/api/conta", { cookie: cookiePedido });
    expect(apagar.status).toBe(204);
    expect(apagar.headers.getSetCookie().some((l) => l.startsWith("__Host-amparo_sessao=;"))).toBe(
      true,
    );
    const pedido = await env.DB.prepare(
      "SELECT cliente_id, cliente_nome, cliente_telefone, anonimizado_em FROM pedidos WHERE codigo = ?",
    )
      .bind(codigo)
      .first();
    expect(pedido).toMatchObject({ cliente_id: null, cliente_nome: null, cliente_telefone: null });
    expect(pedido?.anonimizado_em).not.toBeNull();
    const cliente = await env.DB.prepare(
      "SELECT id FROM clientes WHERE google_sub = 'google-sub-pedido'",
    ).first();
    expect(cliente).toBeNull();
    expect((await requisitar("GET", "/api/conta", { cookie: cookiePedido })).status).toBe(401);
  });

  it("sair encerra a sessão no servidor", async () => {
    const cookieSair = await sessaoDe("google-sub-sair", "sair@exemplo.com");
    expect((await requisitar("GET", "/api/conta", { cookie: cookieSair })).status).toBe(200);
    expect((await requisitar("POST", "/api/conta/sair", { cookie: cookieSair })).status).toBe(204);
    expect((await requisitar("GET", "/api/conta", { cookie: cookieSair })).status).toBe(401);
  });
});
