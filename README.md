# Cardápio Digital · Panificadora Amparo

Cardápio digital da Panificadora Amparo (Amparo/SP), desenvolvido pela STS — Scalari Tech System.

- Plano e fases: [PLANO.md](PLANO.md)
- Deploy na Cloudflare: [docs/DEPLOY.md](docs/DEPLOY.md)
- Segurança: [docs/SEGURANCA.md](docs/SEGURANCA.md)

## Estrutura

| Pasta             | O que é                                                                       |
| ----------------- | ----------------------------------------------------------------------------- |
| `apps/cardapio`   | Site público (React + Vite), celular primeiro                                 |
| `apps/admin`      | Painel da padaria, publicado em `/admin` atrás do Cloudflare Access           |
| `worker`          | Cloudflare Worker (Hono): API `/api/*`, entrega do `/admin`, cabeçalhos       |
| `packages/shared` | Schemas Zod, formatação de dinheiro, cabeçalhos de segurança, tokens CSS      |
| `db/migrations`   | Migrations do D1 (geradas pelo Drizzle a partir de `worker/src/db/schema.ts`) |
| `db/seed`         | Carga inicial com os produtos reais da proposta (sem preço)                   |

## Rodar localmente

Requer Node 20.19+.

```bash
npm install
cp .dev.vars.example .dev.vars   # libera o /admin só em localhost
npm run db:migrate:local
npm run db:seed:local
npm run dev                      # build + wrangler dev em http://localhost:8787
```

Rodou `npm run build` de novo? Reinicie o `wrangler dev` (o build apaga e recria `dist/`,
e o servidor local pode continuar com a lista antiga de arquivos).

Para mexer só no visual do cardápio com recarga instantânea: deixe o `npm run dev` rodando
e, em outro terminal, `npm run dev:cardapio` (Vite em http://localhost:5173, com `/api` apontando para o Worker).

## Qualidade

```bash
npm run check   # lint + formatação + tipos + testes + build
```

Os testes do Worker rodam dentro do runtime da Cloudflare (Miniflare) com as mesmas migrations e a mesma carga inicial de produção.

## Banco

Mudou `worker/src/db/schema.ts`? Gere a migration e revise o SQL antes de aplicar:

```bash
npm run db:generate
npm run db:migrate:local
```
