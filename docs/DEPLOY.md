# Deploy na Cloudflare

O projeto roda como **um Worker com arquivos estáticos**: o cardápio é servido direto pela CDN e só `/api/*` e `/admin*` passam pelo código.
O banco é o **Cloudflare D1**.

## 1. Criar o banco (uma vez)

```bash
npx wrangler login
npx wrangler d1 create panificadora-amparo
```

Copie o `database_id` que o comando mostrar para `wrangler.jsonc` (campo `d1_databases[0].database_id`).
O id não é segredo, mas só funciona com a sua conta.

## 2. Aplicar migrations e carga inicial

```bash
npm run db:migrate:remote
npm run db:seed:remote     # só na primeira vez (é idempotente, mas não precisa repetir)
```

## 3. Deploy automático pelo GitHub (Workers Builds)

No painel da Cloudflare: **Workers & Pages → Create → Import a repository**, escolha o repositório e use:

| Campo          | Valor                                                                 |
| -------------- | --------------------------------------------------------------------- |
| Build command  | `npm ci && npm run build`                                             |
| Deploy command | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` |
| Root directory | `/`                                                                   |

Cada push na `main` gera build, aplica migrations pendentes e publica.
O GitHub Actions (`.github/workflows/ci.yml`) roda lint, tipos, testes, build, `npm audit` e varredura de segredos em todo push e PR.

## 4. Pedidos online (Fase 2): Turnstile, limite e LGPD

Sem estes passos o cardápio funciona, mas a API **recusa pedidos** (falha fechada, resposta 503).

1. **Turnstile** (anti-robô, grátis): painel da Cloudflare → **Turnstile → Add widget** → domínio do cardápio,
   modo _Managed_. Copie as duas chaves.
2. Chave pública: em `wrangler.jsonc` → `vars.TURNSTILE_SITE_KEY` (ou nas variáveis do Worker no painel).
3. Chave secreta, **nunca no código**:
   ```bash
   npx wrangler secret put TURNSTILE_SECRET
   ```
4. **Limite por IP** (`ratelimits` no `wrangler.jsonc`): 5 envios por minuto por IP. Já vai no deploy.
5. **Cron da LGPD** (`triggers.crons`): todo dia às 06:00 UTC apaga nome, telefone, endereço e recados de
   pedidos com mais de 90 dias. Já vai no deploy; confira em **Workers → Triggers**.

Cadastros que a padaria faz (por enquanto direto no banco; na Fase 3, pelo painel):

```bash
# WhatsApp oficial (só dígitos, com 55 e DDD)
npx wrangler d1 execute DB --remote --command "INSERT INTO configuracoes (chave, valor) VALUES ('whatsapp', '55DDDNUMERO')"
# Bairro atendido e taxa em centavos (ex.: R$ 7,00 = 700)
npx wrangler d1 execute DB --remote --command "INSERT INTO zonas_entrega (bairro, taxa_centavos) VALUES ('Nome do bairro', 700)"
```

Mesas: o token de cada QR Code tem de ser aleatório (32 caracteres hexadecimais). O gerador de QR Code entra
no painel (Fase 3); até lá, não cadastre mesas à mão.

## 5. Painel (Fase 3): fotos/vídeos (R2) e primeiro dono

1. **R2** (fotos, vídeos e legendas enviados pelo painel). Precisa estar ativado na conta:
   ```bash
   npx wrangler r2 bucket create panificadora-amparo-midia
   ```
2. **Primeiro dono do painel** (depois ele libera a equipe em _Ajustes_):
   ```bash
   npx wrangler d1 execute DB --remote --command "INSERT INTO usuarios_admin (email, papel) VALUES ('email-do-dono@exemplo.com', 'dono')"
   ```
   O e-mail precisa ser o mesmo usado no login do Cloudflare Access (passo 6).

## 6. Painel: Cloudflare Access

1. **Zero Trust → Access → Applications → Add → Self-hosted.**
2. Domínio do cardápio com os caminhos `/admin` e `/api/admin`.
3. Política: só os e-mails da equipe da padaria (login por código no e-mail ou Google).
4. Copie o **Application Audience (AUD) tag** e o domínio da equipe (`<equipe>.cloudflareaccess.com`).
5. Preencha `ACCESS_TEAM_DOMAIN` e `ACCESS_AUD` em `vars` no `wrangler.jsonc` (não são segredos) e faça o deploy.
   Não use o painel do Worker para isso: cada deploy sobrescreve as variáveis com as do `wrangler.jsonc`.

Enquanto essas variáveis estiverem vazias, o painel fica fechado para todo mundo (falha fechada).
`DEV_ADMIN_BYPASS` deve ficar vazio em produção; mesmo preenchido, só vale em `localhost`.
Nunca rode `wrangler dev` com `--ip 0.0.0.0` numa rede que não seja sua (alguém na rede poderia se passar por `localhost`).

### Teste de fumaça depois de cada deploy

Todos precisam responder **403** (ou não devolver o HTML do painel):

```bash
for p in /admin /admin/ /admin/index.html /%61dmin/index.html /admin%2findex.html /admin/./index.html /api/admin/eu; do
  curl -s -o /dev/null -w "%{http_code}  $p\n" "https://SEU-DOMINIO$p"
done
```

E um arquivo de `/assets/` que não existe precisa voltar **404** (não o HTML do cardápio), senão o
navegador guardaria um erro com cache de 1 ano:

```bash
curl -s -o /dev/null -w "%{http_code}\n" "https://SEU-DOMINIO/assets/nao-existe.js"
```

## 7. Antes de lançar (Fase 5)

- Remover o `noindex` (`apps/cardapio/index.html`, `robots.txt` e `X-Robots-Tag` em `apps/cardapio/vite.config.ts`).
- Domínio próprio e HSTS com `preload`, se a padaria quiser.
- Backup: o D1 guarda 30 dias de histórico (Time Travel). Restaurar: `npx wrangler d1 time-travel restore panificadora-amparo --timestamp=<data>`.
