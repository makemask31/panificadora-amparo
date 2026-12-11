/**
 * Fonte única dos cabeçalhos de segurança.
 * Usada pelo Worker (respostas da API e do /admin) e pelo build do cardápio,
 * que gera o arquivo `_headers` dos arquivos estáticos a partir daqui.
 */
export const CSP = [
  "default-src 'self'",
  // Cloudflare Turnstile (anti-robô no envio do pedido): único domínio externo permitido.
  "script-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

export const CABECALHOS_SEGURANCA: Readonly<Record<string, string>> = {
  "Content-Security-Policy": CSP,
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};
