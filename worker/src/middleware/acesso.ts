import { defineMiddleware } from "hono/handler";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AppEnv } from "../tipos";

/**
 * Protege /admin e /api/admin com o Cloudflare Access.
 * O Access fica na frente (login + 2FA); aqui conferimos o JWT que ele injeta
 * (assinatura RS256, emissor da equipe, audience da aplicação e validade).
 * Falha fechada: sem configuração válida, ninguém entra.
 * A autorização por papel (dono/cozinha) entra na Fase 3, via tabela usuarios_admin.
 */
const DOMINIO_ACCESS = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
const HOSTS_LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** A requisição chegou num endereço local (desenvolvimento)? Em produção a Cloudflare nunca roteia assim. */
export function ehHostLocal(url: URL): boolean {
  return HOSTS_LOCAIS.has(url.hostname);
}

const jwksPorDominio = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function chavesDoAccess(dominio: string) {
  let jwks = jwksPorDominio.get(dominio);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${dominio}/cdn-cgi/access/certs`));
    jwksPorDominio.set(dominio, jwks);
  }
  return jwks;
}

export const exigirAcesso = defineMiddleware<AppEnv>(async (c, next) => {
  const negar = () =>
    c.req.path.startsWith("/api/")
      ? c.json({ erro: "acesso_negado" }, 403)
      : c.text("Acesso negado.", 403);

  // Atalho de desenvolvimento: só vale se a própria requisição chegou em localhost.
  if (
    c.env.DEV_ADMIN_BYPASS === "1" &&
    c.env.AMBIENTE === "desenvolvimento" &&
    ehHostLocal(new URL(c.req.url))
  ) {
    // O papel vem do próprio atalho (e não do texto do e-mail): ninguém vira dono por se chamar assim.
    c.set("usuarioAdmin", { email: "dev@localhost", papel: "dono" });
    await next();
    return;
  }

  const dominio = c.env.ACCESS_TEAM_DOMAIN.trim().toLowerCase();
  const audience = c.env.ACCESS_AUD.trim();
  if (!DOMINIO_ACCESS.test(dominio) || audience.length === 0) return negar();

  const token = c.req.header("Cf-Access-Jwt-Assertion");
  if (!token || token.length > 8192) return negar();

  try {
    const { payload } = await jwtVerify(token, chavesDoAccess(dominio), {
      issuer: `https://${dominio}`,
      audience,
      algorithms: ["RS256"],
      clockTolerance: 30,
    });
    if (typeof payload.email !== "string" || payload.email.length === 0) return negar();
    c.set("usuarioAdmin", { email: payload.email.toLowerCase() });
  } catch {
    return negar();
  }
  await next();
});
