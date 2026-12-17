// Segredos não aparecem no wrangler.jsonc (nem no `wrangler types` do CI): declarados aqui.
// Em produção: `npx wrangler secret put TURNSTILE_SECRET`. Sem ele, pedidos fora de localhost são recusados.
interface Env {
  TURNSTILE_SECRET?: string;
  /** `npx wrangler secret put GOOGLE_CLIENT_SECRET` (login dos clientes com Google). */
  GOOGLE_CLIENT_SECRET?: string;
}

declare namespace Cloudflare {
  interface Env {
    TURNSTILE_SECRET?: string;
    GOOGLE_CLIENT_SECRET?: string;
  }
}
