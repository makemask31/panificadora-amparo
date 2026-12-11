import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
// Import relativo (e não "@amparo/shared") porque a config roda no Node, fora do bundle.
import { CABECALHOS_SEGURANCA } from "../../packages/shared/src/seguranca.ts";

/**
 * Gera o `_headers` dos arquivos estáticos a partir da mesma fonte usada pelo Worker,
 * para o cardápio e a API nunca ficarem com políticas diferentes.
 */
function cabecalhosEstaticos(): Plugin {
  const linhas = Object.entries(CABECALHOS_SEGURANCA).map(([nome, valor]) => `  ${nome}: ${valor}`);
  const conteudo = [
    "/*",
    ...linhas,
    // Pré-lançamento: fora dos buscadores até a padaria aprovar (remover na Fase 5).
    "  X-Robots-Tag: noindex, nofollow",
    // HTML sempre revalida: depois de um deploy ninguém fica preso na versão antiga.
    "  Cache-Control: no-cache",
    "",
    // Arquivos com hash no nome nunca mudam: cache longo ("!" tira o no-cache herdado de /*).
    "/assets/*",
    "  ! Cache-Control",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    "/img/*",
    "  ! Cache-Control",
    "  Cache-Control: public, max-age=86400",
    "",
  ].join("\n");

  return {
    name: "amparo-cabecalhos-estaticos",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source: conteudo });
    },
  };
}

export default defineConfig({
  plugins: [react(), cabecalhosEstaticos()],
  build: {
    // Este build limpa dist/ inteiro: o build do admin (dist/admin) precisa rodar depois.
    outDir: "../../dist",
    emptyOutDir: true,
    target: "es2022",
    // Nada vira data: URI (a CSP só libera fontes do próprio domínio).
    assetsInlineLimit: 0,
  },
  server: {
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
