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

O painel roda num **Worker só dele**, com o mesmo código e o mesmo banco: `wrangler.painel.jsonc`
(endereço `panificadora-amparo-painel.<conta>.workers.dev`). No `workers.dev` o Access só protege o Worker
inteiro; por isso o cardápio (`wrangler.jsonc`, `SITE=cardapio`) não responde `/admin`, e o Worker do painel
(`SITE=painel`) fica todo atrás do Access.

1. **Workers & Pages → panificadora-amparo-painel → Access**: ligue o Access em **All traffic**.
2. Política: só os e-mails da equipe da padaria.
3. Copie o **AUD tag** para `ACCESS_AUD` em `wrangler.painel.jsonc` e faça o deploy do painel:
   `npx wrangler deploy --config wrangler.painel.jsonc`.
4. **Nunca** ligue o Access no Worker do cardápio (`panificadora-amparo`): o cardápio e o login dos clientes
   precisam ficar abertos.

Enquanto `ACCESS_AUD` estiver vazio, o painel fica fechado para todo mundo (falha fechada).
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

## 6.1. Área do cliente: entrar com Google

Enquanto `GOOGLE_CLIENT_ID` estiver vazio, o botão de conta nem aparece no cardápio.

1. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto (ex.: "Panificadora Amparo").
2. **Google Auth Platform → Branding**: nome do app "Panificadora Amparo", e-mail de suporte e logo.
3. **Audience**: tipo **External**. Em modo "Testing" só entram os e-mails da lista de testadores;
   para abrir a todos os clientes, clique em **Publish app** (o Google pede o link da política de privacidade).
4. **Data access**: só os escopos básicos `openid`, `email` e `profile` (não precisam de verificação).
5. **Clients → Create client → Web application**, com a URI de redirecionamento autorizada:
   `https://panificadora-amparo.caioscalari1.workers.dev/api/conta/google/retorno`
   (com domínio próprio, acrescente `https://SEU-DOMINIO/api/conta/google/retorno`).
6. O **Client ID** (termina em `.apps.googleusercontent.com`, não é segredo) vai em `GOOGLE_CLIENT_ID`
   no `wrangler.jsonc`.
7. O **Client secret** vai só como segredo do Worker (cole quando o comando pedir):

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

8. Faça o deploy. O Access fica só no Worker do painel: no do cardápio ele bloquearia a volta do Google.

Como funciona: o login acontece no servidor (código + PKCE + `state` + `nonce`; o `id_token` do Google é
conferido com as chaves públicas dele). A sessão fica num cookie `__Host-` HttpOnly de 30 dias e o banco guarda
só o hash do token. O cliente vê, corrige e apaga os próprios dados em "Minha conta → Meus dados".

## 7. Antes de lançar (Fase 5)

- Remover o `noindex` (`apps/cardapio/index.html`, `robots.txt` e `X-Robots-Tag` em `apps/cardapio/vite.config.ts`).
- Domínio próprio e HSTS com `preload`, se a padaria quiser.
- Backup: o D1 guarda 30 dias de histórico (Time Travel). Restaurar: `npx wrangler d1 time-travel restore panificadora-amparo --timestamp=<data>`.
