import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * "Entrar com Google" (OAuth 2.0 / OpenID Connect, fluxo de código com PKCE, feito no servidor).
 * Nenhum script do Google roda no cardápio: o navegador só é redirecionado.
 */
const AUTORIZACAO = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const CHAVES = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"), {
  timeoutDuration: 5_000,
});
const EMISSORES = ["https://accounts.google.com", "accounts.google.com"];
const CLIENT_ID = /^[0-9A-Za-z-]{10,120}\.apps\.googleusercontent\.com$/;

export interface ConfigGoogle {
  clientId: string;
  clientSecret: string;
}

/** `null` enquanto o login com Google não estiver configurado (área do cliente desligada). */
export function configGoogle(env: Env): ConfigGoogle | null {
  const clientId = env.GOOGLE_CLIENT_ID.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  return CLIENT_ID.test(clientId) && clientSecret ? { clientId, clientSecret } : null;
}

export function base64url(bytes: Uint8Array): string {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Texto aleatório seguro (base64url) com `bytes` bytes de entropia. */
export function aleatorio(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function desafioPkce(verificador: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador));
  return base64url(new Uint8Array(hash));
}

export function urlDoGoogle(p: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  desafio: string;
}): string {
  const url = new URL(AUTORIZACAO);
  url.search = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: p.state,
    nonce: p.nonce,
    code_challenge: p.desafio,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

export interface IdentidadeGoogle {
  /** Identificador fixo da conta Google. */
  sub: string;
  email: string;
  nome: string | null;
}

/**
 * Troca o código pelo `id_token` (direto com o Google, com o segredo do servidor) e confere
 * assinatura, emissor, público, validade, `nonce` e e-mail verificado.
 */
export async function trocarCodigo(
  config: ConfigGoogle,
  p: { code: string; redirectUri: string; verificador: string; nonce: string },
): Promise<IdentidadeGoogle> {
  const resposta = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: p.code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: p.redirectUri,
      grant_type: "authorization_code",
      code_verifier: p.verificador,
    }),
    // Google lento não segura a requisição do cliente.
    signal: AbortSignal.timeout(8_000),
  });
  if (!resposta.ok) throw new Error("google_token_recusado");
  const dados: unknown = await resposta.json();
  const idToken =
    typeof dados === "object" && dados !== null && "id_token" in dados ? dados.id_token : null;
  if (typeof idToken !== "string") throw new Error("google_sem_id_token");

  const { payload } = await jwtVerify(idToken, CHAVES, {
    issuer: EMISSORES,
    audience: config.clientId,
    algorithms: ["RS256"],
    clockTolerance: 60,
  });
  const {
    sub,
    email,
    email_verified: verificado,
    nonce,
    name,
  } = payload as Record<string, unknown>;
  if (nonce !== p.nonce) throw new Error("google_nonce_invalido");
  if (verificado !== true || typeof email !== "string" || typeof sub !== "string") {
    throw new Error("google_email_nao_verificado");
  }
  const nome = typeof name === "string" ? name.trim().slice(0, 60) : "";
  return { sub: sub.slice(0, 255), email: email.toLowerCase().slice(0, 254), nome: nome || null };
}
