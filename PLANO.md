# Cardápio Digital — Panificadora Amparo (STS)

Plano de arquitetura v0 · 10/12/2026 · baseado em "STS x Panificadora Amparo - Proposta certa.html"

## 1. O que a proposta pede (resumo)

| Bloco da proposta                                                                  | Status no projeto                         |
| ---------------------------------------------------------------------------------- | ----------------------------------------- |
| Abertura de forno (PÃES. BOLOS. DOCES., < 2 s)                                     | Fase 1                                    |
| Cardápio interativo: chips de categoria, uso com uma mão, ficha do produto         | Fase 1                                    |
| Direto do forno: feed vertical de vídeos (Reels) com "PEDIR ESTE"                  | Fase 1 (front) / Fase 3 (upload no admin) |
| Sacola + encomenda com data desejada, retirada/entrega                             | Fase 1 (front) / Fase 2 (servidor)        |
| O padeiro (personagem que chama atendimento humano)                                | Fase 1                                    |
| Painel: preços, fotos, vídeos, disponibilidade (pausa), adicionar/excluir produtos | Fase 3                                    |
| Pedidos organizados + impressora na cozinha                                        | Fases 2 e 4                               |
| QR Code por mesa                                                                   | Fases 2 e 3                               |
| Taxas de entrega                                                                   | Fases 2 e 3                               |
| 3D / AR (Etapa 3 da proposta)                                                      | Fora deste ciclo                          |
| Relatórios "mais pedidos", cardápios sazonais                                      | Depois                                    |

**Identidade (da proposta, não muda):** Creme `#FAF6EC`, Creme 2 `#F3EBD8`, Trigo `#C99A3E` / `#8F6820` / `#EBD7A4`,
Azul padaria `#1F3F86`, Chocolate `#3A2218` / `#6A5042`, Morango `#D1455A`, Azul claro `#E9EFFA`.
Fontes: Fraunces (títulos/produtos), Great Vibes (script do logo), Manrope (texto).
Logotipo oficial sem alteração; espiga e pão como sinais de marca.

**Dados reais disponíveis (sem inventar nada):** 6 categorias e 26 produtos, com 23 fotos webp embutidas na proposta.
Nenhum preço informado → `preco_centavos = NULL` ("Sob consulta"), para a padaria preencher no painel.

- Destaques (4): Morango do amor, Sonho de creme, Torta banoffee, Bolo suave de limão com doce de leite
- Bolos (6): chocolate com cerejas, cobertura de chocolate, chocolate com granulado, confeitado, chantilly com ameixa, raspas de chocolate
- Doces e sobremesas (5): Pudim, Mousse de maracujá, Brownie, Docinhos confeitados, Cookie de gotas de chocolate
- Salgados (5): Sanduíche comprido, Espetinho empanado, Torta salgada, Enrolado de queijo, Pizza (sem foto)
- Pães (4): Croissant, Chocotone, Rolinho de coco, Pãozinho dourado
- Biscoitos (2): de chocolate, de maisena (sem foto)

Opções de encomenda da proposta (Tamanho / Embalagem / Porção) entram como grupos de opção editáveis, sem acréscimo de preço até a padaria definir.

## 2. Decisões fechadas (10/12/2026)

- **Banco: Cloudflare D1.** A Cloudflare não hospeda PostgreSQL; para ficar tudo dentro da Cloudflare, o banco é o D1 (SQL, motor SQLite).
  O D1 só é acessível pelo Worker via _binding_: não tem porta aberta nem senha na internet. Backups com Time Travel (30 dias).
  O schema fica em Drizzle: se um dia precisar migrar para Postgres, a troca é pequena.
- **Hospedagem: Cloudflare Workers com assets estáticos**, com deploy automático pelo GitHub (mesmo fluxo do site da STS).
- **Login do admin: Cloudflare Access** (código no e-mail ou Google, 2FA), com o JWT conferido no Worker.
- **Visual: só a identidade da proposta**, sem referências externas.

## 3. Stack

| Camada               | Escolha                                                             | Por quê                                                 |
| -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------- |
| Front do cardápio    | Vite + React + TypeScript                                           | Leve, rápido no celular, build estático                 |
| Painel admin         | Vite + React + TypeScript (build separado)                          | Código do admin nunca vai para o celular do cliente     |
| API                  | Hono no Worker                                                      | Pequeno, tipado, feito para Workers                     |
| Validação            | Zod (pacote compartilhado front + API)                              | Mesma regra nos dois lados; servidor sempre revalida    |
| Banco                | Cloudflare D1 (binding `DB`)                                        | Tudo na Cloudflare, sem senha exposta                   |
| ORM / migrations     | Drizzle ORM + `wrangler d1 migrations` (SQL versionado)             | Queries parametrizadas, migrations revisáveis           |
| Fotos e vídeos       | Cloudflare R2                                                       | Barato, sem custo de saída, URL assinada para upload    |
| Login do admin       | Cloudflare Access (Zero Trust) + checagem do JWT no Worker          | Sem senha guardada por nós, 2FA, grátis até 50 usuários |
| Anti-spam no pedido  | Cloudflare Turnstile + Rate Limiting binding                        | Sem CAPTCHA chato, bloqueia robôs                       |
| Tempo real (cozinha) | Durable Object com WebSocket (fallback: polling)                    | Pedido aparece na hora                                  |
| Qualidade            | ESLint (typescript-eslint strict), Prettier, `tsc --noEmit`, Vitest | Gate a cada entrega                                     |
| CI                   | GitHub Actions: lint, typecheck, test, build, `npm audit`, gitleaks | Nada sobe com erro ou segredo                           |

## 4. Arquitetura de pastas

```
panificadora-amparo/
├─ apps/
│  ├─ cardapio/                 # site público (celular primeiro)
│  │  ├─ index.html
│  │  ├─ public/                # favicon, manifest, robots.txt
│  │  └─ src/
│  │     ├─ App.tsx             # estado da página, sacola, gavetas
│  │     ├─ features/
│  │     │  ├─ menu/            # abertura de forno, topo, chips, categorias (lista e carrossel)
│  │     │  ├─ pedido/          # ficha do produto, sacola, barra da sacola, finalização
│  │     │  ├─ reels/           # "Direto do forno" (faixa + feed vertical)
│  │     │  └─ padeiro/         # personagem animado + atendimento humano
│  │     ├─ components/         # Gaveta (<dialog>), Aviso, Foto, ícones
│  │     ├─ lib/                # api, sacola (regras + armazenamento), mensagem do WhatsApp
│  │     └─ styles/             # base.css e app.css (tokens em packages/shared/src/tokens.css)
│  └─ admin/                    # painel (atrás do Cloudflare Access)
│     └─ src/
│        ├─ pages/
│        │  ├─ produtos/        # listar, adicionar, editar, pausar, excluir, preço, foto
│        │  ├─ categorias/
│        │  ├─ reels/           # upload e ordem dos vídeos
│        │  ├─ pedidos/         # lista, status, detalhe, reimprimir
│        │  ├─ cozinha/         # tela da cozinha em tempo real + impressão
│        │  ├─ mesas/           # cadastro de mesas + gerar QR Code
│        │  ├─ entrega/         # bairros, taxas, pedido mínimo
│        │  └─ configuracoes/   # WhatsApp, horários, dados da loja
│        ├─ components/
│        └─ lib/
├─ worker/                      # API + entrega dos dois builds
│  └─ src/
│     ├─ index.ts               # Hono app, roteamento, assets
│     ├─ routes/
│     │  ├─ public/             # GET /api/cardapio, POST /api/pedidos, GET /api/mesa/:token
│     │  └─ admin/              # /api/admin/* (só com JWT do Access válido)
│     ├─ middleware/            # auth-access, rate-limit, security-headers, erros
│     ├─ services/              # preço no servidor, taxa de entrega, pedidos, R2
│     ├─ realtime/              # Durable Object da cozinha
│     └─ db/                    # cliente D1 + schema Drizzle
├─ packages/
│  └─ shared/                   # schemas Zod, tipos, formatação de dinheiro
├─ db/
│  ├─ migrations/               # SQL gerado e revisado
│  └─ seed/                     # 6 categorias + 26 produtos da proposta (sem preço)
│                               # fotos da proposta: apps/cardapio/public/img (CDN, sem custo);
│                               # uploads do painel (Fase 3) vão para o R2 em /media
├─ docs/                        # ARQUITETURA.md, SEGURANCA.md, DEPLOY.md, LGPD.md
├─ .github/workflows/ci.yml
├─ wrangler.jsonc               # Worker, assets, D1, R2, DO, rate limit
├─ .dev.vars.example            # variáveis locais (sem valores reais)
├─ eslint.config.js · tsconfig.base.json · package.json (npm workspaces)
└─ README.md
```

## 5. Banco de dados (primeiro desenho)

- `categorias` (id, nome, slug, ordem, ativa)
- `produtos` (id, categoria_id, nome, descricao, composicao, medida, preco_centavos NULL = sob consulta, foto_key, destaque, disponivel, ordem, excluido_em, timestamps)
- `grupos_opcao` / `opcoes` / `produto_grupos_opcao` (Tamanho, Embalagem, Porção; acréscimo em centavos)
- `reels` (id, titulo, video_key, poster_key, produto_id, ordem, ativo)
- `mesas` (id, numero, token aleatório de 128 bits, ativa)
- `zonas_entrega` (id, bairro, taxa_centavos, ativa) + pedido mínimo em `configuracoes`
- `pedidos` (id, codigo curto, tipo mesa|retirada|entrega, mesa_id, cliente_nome, cliente_telefone, endereco, zona_id, data_desejada, observacoes, subtotal, taxa, total, status novo|preparo|pronto|entregue|cancelado, impresso_em, timestamps)
- `pedido_itens` (pedido_id, produto_id, nome e preço "congelados" no momento do pedido, qtd, opcoes em JSON, recado)
- `auditoria_admin` (quem, ação, entidade, antes/depois, quando)
- `configuracoes` (whatsapp, horários, textos)

Dinheiro sempre em centavos inteiros. Produto excluído vira _soft delete_ para não quebrar pedidos antigos.
Datas em UTC (ISO 8601); `PRAGMA foreign_keys` ligado, `CHECK` nos status e valores, índices em `pedidos(status, criado_em)` e `produtos(categoria_id, ordem)`.

## 6. Segurança (aplicada desde a Fase 0)

- **Preço só no servidor:** o front manda id + quantidade + opções; o total é recalculado na API.
- **Validação Zod** em toda entrada; queries só via Drizzle (parametrizadas).
- **Admin atrás do Cloudflare Access** + verificação do JWT (assinatura, `aud`, expiração) em toda rota `/api/admin`.
- **Perfis:** dono (tudo) e cozinha (pedidos e impressão).
- **Banco fechado:** o D1 só responde ao Worker pelo binding; migrations só pelo `wrangler` com token restrito no CI.
- **Headers:** CSP restrita, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`.
- **Anti-abuso:** Turnstile + rate limit no POST de pedidos; token de mesa aleatório (não dá para adivinhar outra mesa).
- **Upload:** URL assinada do R2 com tipo e tamanho limitados (imagem/vídeo), nome gerado pelo servidor.
- **LGPD:** só nome, telefone e endereço quando for entrega; prazo de retenção dos dados de cliente; aviso de privacidade.
- **Segredos:** `wrangler secret` / bindings; nada no repositório; gitleaks no CI.
- **Admin e API fora do Google:** `noindex` e `robots.txt`.

## 7. Fases e portões de qualidade

Cada fase só fecha com: `lint` + `typecheck` + `test` + `build` verdes, e revisão dos agentes ECC
(`security-reviewer`, `code-reviewer`/`typescript-reviewer`, `database-reviewer` quando mexer no banco, `a11y-architect` no front).

| Fase                     | Entrega                                                                                                                   | Gate extra                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 0 · Fundação             | Monorepo, lint/TS/test/CI, wrangler, headers, schema + migrations + seed, fotos extraídas                                 | security + database review                |
| 1 · Cardápio público     | Abertura, chips, lista, destaques, ficha, sacola, checkout (mensagem WhatsApp), Reels, padeiro; lendo `GET /api/cardapio` | a11y + Lighthouse mobile                  |
| 2 · Pedidos no servidor  | `POST /api/pedidos`, preço no servidor, mesa por QR, taxa por bairro, Turnstile, rate limit                               | security review focado em entrada pública |
| 3 · Painel admin         | Access, CRUD de produtos (adicionar/excluir/pausar/preço/foto), Reels, pedidos, mesas + QR, taxas, auditoria              | security review focado em autorização     |
| 4 · Cozinha e impressora | Tela da cozinha em tempo real + impressão automática                                                                      | teste com a impressora real               |
| 5 · Refinamento          | SEO, acessibilidade, performance, testes Android/iOS                                                                      | `seo` + `frontend-a11y` do ECC            |

## 8. Impressora da cozinha (para decidir na Fase 4)

Navegador na nuvem não imprime sozinho numa impressora local. Duas saídas:

1. **Mais simples:** tablet/PC na cozinha com a tela "Cozinha" aberta no Chrome em modo quiosque com impressão automática; cupom formatado para 58/80 mm.
2. **Mais robusta:** pequeno agente local que recebe o pedido e manda ESC/POS direto para a impressora de rede/USB.

Precisamos do modelo da impressora e de como ela se conecta (USB, rede ou Bluetooth).

## 9. Andamento

- **Fase 0 · Fundação — concluída em 10/12/2026.** Monorepo, D1 (13 tabelas, CHECKs, gatilhos), carga com os 26 produtos
  e 23 fotos da proposta, Worker com cabeçalhos e Access, CI, 25 testes. Revisão ECC (segurança, banco, TypeScript) em
  `docs/SEGURANCA.md`, com as regras que a Fase 2 precisa seguir.
- **Fase 1 · Cardápio público — concluída em 10/12/2026.** Abertura de forno, chips, destaques em carrossel, lista,
  ficha com opções obrigatórias, sacola (salva no aparelho sem preço nem dado pessoal), finalização pela
  mensagem do WhatsApp, "Direto do forno" pronto para vídeos, padeiro animado com atendimento humano.
  Fontes auto-hospedadas. Revisão ECC de segurança, React e acessibilidade em `docs/SEGURANCA.md`.
  Pendências levadas adiante: legendas dos vídeos (Fase 3), WhatsApp oficial e preços (padaria).
- **Fase 2 · Pedidos no servidor — concluída em 10/12/2026.** `POST /api/pedidos` com preço sempre recalculado no
  servidor, itens "sob consulta" com total a confirmar, chave de idempotência, gravação atômica, código aleatório,
  QR Code de mesa (`/mesa/<token>`), taxa por bairro e pedido mínimo, Turnstile, limite por mesa/rede/telefone e
  rotina diária da LGPD (90 dias). Na tela: confirmação com o código e aviso opcional pelo WhatsApp.
  Para ativar em produção: chaves do Turnstile e cadastros da padaria (ver `docs/DEPLOY.md`, seção 4).
- **Fase 3 · Painel — concluída em 10/12/2026.** Papéis dono/cozinha, auditoria, produtos (criar, editar, preço,
  pausar, excluir, foto), acréscimos por opção, vídeos do "Direto do forno" com capa e legenda (R2), pedidos com
  status (atualiza sozinho), mesas com QR Code para imprimir, bairros e taxas, WhatsApp, pedido mínimo e equipe.
  Para ativar: bucket R2 e primeiro dono (`docs/DEPLOY.md`, seção 5).
- **Fase 4 · Cozinha e impressora USB — concluída em 10/12/2026.** Tela da cozinha em colunas (novo, preparo,
  pronto), aviso sonoro, atualização a cada 8 s, impressão automática pela impressora padrão do Windows com o
  Chrome em `--kiosk-printing` (sem programa extra), 1ª via reservada no servidor (nunca imprime em dobro),
  reimpressão com limite e auditoria, comanda 58/80 mm com dados mínimos. Instalação: `docs/COZINHA.md`.
- **Botão de WhatsApp do cliente no painel — 11/12/2026.** Conversa aberta com saudação pronta (avisa quando
  o pedido está pronto).
- **Fase 6 · Área do cliente — 17/12/2026.** Login com Google (OIDC no servidor, PKCE, sessão em cookie
  `__Host-` HttpOnly, só o hash no banco), "Minha conta" com pedidos e andamento atualizando sozinho, "Pedir de
  novo" com os preços de hoje, até 5 endereços salvos que preenchem o pedido, perfil e exclusão da conta (LGPD).
  Ativação: `docs/DEPLOY.md`, seção 6.1.

## 10. O que precisamos da padaria (sem isso fica "a configurar")

Número oficial do WhatsApp · preços · bairros e taxas de entrega · pedido mínimo · horários · quantidade de mesas ·
modelo da impressora · vídeos para os Reels · confirmação dos nomes e descrições dos produtos.
