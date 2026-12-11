/**
 * Confere o token do Cloudflare Turnstile no servidor (o widget no celular sozinho não protege nada).
 * Falha fechada: qualquer erro de rede ou resposta estranha conta como "não passou".
 */
export async function verificarTurnstile(
  token: string,
  segredo: string,
  ip: string | null,
  esperado: { hostname: string; action: string },
): Promise<boolean> {
  if (!token) return false;
  const corpo = new FormData();
  corpo.append("secret", segredo);
  corpo.append("response", token);
  if (ip) corpo.append("remoteip", ip);
  try {
    const resposta = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: corpo,
      signal: AbortSignal.timeout(5000),
    });
    if (!resposta.ok) return false;
    const dados = await resposta.json<{
      success?: unknown;
      hostname?: unknown;
      action?: unknown;
    } | null>();
    // Além de "passou", o token tem de ser deste site e deste formulário.
    return (
      dados?.success === true &&
      dados.hostname === esperado.hostname &&
      dados.action === esperado.action
    );
  } catch {
    return false;
  }
}
