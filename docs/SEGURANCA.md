# Segurança

Registro das decisões de segurança e do que já foi verificado a cada fase.

## Princípios

- **Falha fechada:** sem configuração válida do Access, o painel não abre para ninguém.
- **Preço só no servidor** (Fase 2): o cliente manda id, quantidade e opções; o total é recalculado na API.
- **Defesa em profundidade:** Zod na API + `CHECK`/chaves estrangeiras no banco repetem as mesmas regras.
- **Dados mínimos (LGPD):** nome e telefone só quando necessário; endereço só para entrega.
- **Nada de segredo no repositório:** variáveis no painel da Cloudflare; `.dev.vars` ignorado pelo git; gitleaks no CI.

## Controles da Fase 0

| Controle                                                                                          | Onde                                                     |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Cabeçalhos (CSP restrita, HSTS, nosniff, frame DENY, COOP/CORP, Permissions-Policy)               | `packages/shared/src/seguranca.ts` → Worker e `_headers` |
| CSP sem `unsafe-inline`/`unsafe-eval`, fontes e imagens só do próprio domínio                     | idem                                                     |
| Painel e API do painel atrás do Cloudflare Access + JWT conferido (RS256, `iss`, `aud`, validade) | `worker/src/middleware/acesso.ts`                        |
| Atalho de desenvolvimento só em `localhost`                                                       | idem                                                     |
| Erros sem detalhes internos                                                                       | `worker/src/index.ts` (`onError`)                        |
| Sem CORS (API só para o próprio domínio)                                                          | Worker não envia `Access-Control-*`                      |
| Mídia só de `/img` ou `/media` do próprio site                                                    | schema Zod + `CHECK` no banco                            |
| Banco acessível só pelo binding do Worker                                                         | D1                                                       |
| Pré-lançamento fora dos buscadores                                                                | `noindex` + `robots.txt`                                 |

## Testes de segurança automatizados

`worker/test/api.test.ts`: cabeçalhos em toda resposta (comparados com a fonte única), painel negado sem token,
com token malformado, `alg: none`, HS256, chave errada, `aud`/`iss` errados, vencido ou sem e-mail; token válido aceito
(JWKS simulado); atalho de desenvolvimento bloqueado fora de localhost; `no-store` no painel; 404 sem vazamento;
banco rejeitando dados fora das regras e mantendo `atualizado_em`.
`packages/shared/src/cardapio.test.ts`: caminho de mídia recusa URL externa, `..`, `javascript:` e `data:`.

## Revisões

As revisões dos agentes ECC (security-reviewer, database-reviewer, typescript-reviewer) de cada fase estão resumidas abaixo.

### Fase 0 (10/12/2026)

Nenhum achado crítico. `npm audit --omit=dev`: 0 vulnerabilidades.

| Achado                                                                                              | Origem     | Situação                                                                                                                     |
| --------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Respostas do painel (403, redirect) sem `Cache-Control`                                             | security   | Corrigido: `no-store` em todo `/admin*` e `/api/admin*`                                                                      |
| Roteamento `run_worker_first` × caminhos codificados (`/%61dmin/`)                                  | security   | Pacote do admin não tem segredo; dados só na API protegida. Teste de fumaça no primeiro deploy + Access na borda (DEPLOY.md) |
| Pedido sem chave de idempotência                                                                    | database   | Corrigido: `chave_idempotencia` + índice único parcial                                                                       |
| LGPD: retenção de nome/telefone/endereço                                                            | database   | Coluna `anonimizado_em` + CHECK pronto; rotina agendada na Fase 2                                                            |
| `atualizado_em` só no INSERT                                                                        | database   | Corrigido: gatilhos (migration 0001)                                                                                         |
| `opcoes_json` sem checar tipo                                                                       | database   | Corrigido: `json_type = 'array'`                                                                                             |
| Código do pedido frouxo                                                                             | database   | Corrigido: 6–12 caracteres A–Z/0–9 (gerador aleatório na Fase 2)                                                             |
| Resposta do `/api/admin/eu` aceitava não-string                                                     | typescript | Corrigido                                                                                                                    |
| Faltavam testes do caminho válido do JWT e de cache/404 do painel                                   | typescript | Corrigido (25 testes)                                                                                                        |
| Regra global do ESLint quebrando no `eslint.config.js` e afrouxando `restrict-template-expressions` | typescript | Pendente: o hook de proteção de config bloqueia a edição; ajuste manual indicado ao responsável                              |
| `esbuild` antigo (moderado) dentro do `drizzle-kit`                                                 | npm audit  | Só desenvolvimento; afeta o servidor de dev do esbuild, que o drizzle-kit não usa. Acompanhar atualização                    |

Regras registradas para a Fase 2 (pedidos): pedido + itens num único `batch` do D1; limite de itens por pedido;
preço relido do banco (recusar produto sem preço, pausado ou excluído); transição de status com
`UPDATE ... WHERE status = ?`; código aleatório com nova tentativa em conflito; rotina de anonimização (LGPD);
Turnstile + rate limit + limite de tamanho do corpo; checagem de `Origin` nas rotas POST do painel;
não registrar dados pessoais nos logs.

### Fase 1 (10/12/2026) — cardápio público

Revisões ECC: security-reviewer (0 crítico/alto), react-reviewer, a11y-architect (WCAG 2.2 AA).
`npm audit --omit=dev`: 0 vulnerabilidades. 45 testes passando.

| Achado                                                                                       | Origem                  | Situação                                                                           |
| -------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| Mensagem do WhatsApp podia sair desatualizada se a sacola mudasse depois de revisar          | react                   | Corrigido: mensagem recalculada da sacola atual                                    |
| Arquivo inexistente em `/assets/` voltava o HTML do cardápio com cache de 1 ano              | navegador (teste local) | Corrigido: `/assets/*` passa pelo Worker e vira 404 `no-store`; teste automatizado |
| HTML sem regra de cache                                                                      | security                | Corrigido: HTML sempre revalida; só arquivos com hash têm cache longo              |
| Fechamento atrasado do `<dialog>` podia desfazer a troca de gaveta                           | react                   | Corrigido: fechamento por código é consumido uma vez                               |
| Arrastar seleção até o fundo fechava a gaveta                                                | react                   | Corrigido                                                                          |
| Vídeos baixando escondidos                                                                   | react                   | Corrigido: conteúdo só monta com a gaveta aberta                                   |
| Sacola cheia / limite por item falhava calado                                                | react                   | Corrigido: a ficha explica o motivo                                                |
| Sem tempo limite na API e sem ErrorBoundary                                                  | react                   | Corrigido: 10 s + tela de "Recarregar"                                             |
| Foco perdido (abertura, chips, "Rever mensagem", remover item, Reels → produto)              | a11y                    | Corrigido                                                                          |
| Aviso fora do modal não era anunciado                                                        | a11y                    | Corrigido: status dentro da própria gaveta                                         |
| Contraste da borda dos campos, texto pequeno (9–10 px), alto contraste do Windows, zoom 400% | a11y                    | Corrigido                                                                          |
| Vídeos sem pausa e sem faixa de contraste                                                    | a11y                    | Corrigido                                                                          |
| Seletores montados com dado da API                                                           | security                | Corrigido: `CSS.escape`                                                            |
| Legendas dos vídeos (WCAG 1.2.2)                                                             | a11y                    | Pendente para a Fase 3 (upload de vídeo com `.vtt` no painel)                      |
| Aviso de privacidade antes do envio                                                          | security                | Corrigido: texto junto da prévia da mensagem                                       |

Dados pessoais no cardápio: nome, endereço e referência ficam só na memória da tela e saem apenas
na mensagem que o próprio cliente envia pelo WhatsApp. O aparelho guarda só ids e quantidades da sacola.

### Fase 2 (10/12/2026) — pedidos no servidor

Revisões ECC: security-reviewer (0 crítico) e database-reviewer (0 alto). `npm audit --omit=dev`: 0.
63 testes passando (38 do Worker, incluindo 17 só do envio de pedido).

Camadas do `POST /api/pedidos`, nesta ordem: corpo até 16 KB → só JSON → só do próprio site (Origin)
→ schema estrito (sem campo de preço) → limite por mesa / rede (IPv6 por /64) / telefone → Turnstile
(sucesso + domínio + ação) → regras no servidor (preço, opções, disponibilidade, mesa, bairro, mínimo, teto)
→ gravação atômica com chave de idempotência.

| Achado                                                                                                        | Origem              | Situação                                                                    |
| ------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------- |
| Log de erro levava nome, telefone e endereço (mensagem do Drizzle inclui os parâmetros) e ficava fora da LGPD | security (alto)     | Corrigido: log só com o tipo do erro; erro de banco relançado sem texto     |
| Detecção de UNIQUE lia texto digitado pelo cliente                                                            | security            | Corrigido: só a mensagem original do D1 + releitura pela chave              |
| Limite por IP travaria as mesas no Wi-Fi da loja; IPv6 burlava                                                | security            | Corrigido: mesa conta por mesa; rede por /64; também por telefone           |
| Turnstile só conferia "sucesso"                                                                               | security            | Corrigido: confere domínio e ação                                           |
| Atalho local dependia só do host                                                                              | security            | Corrigido: exige também `AMBIENTE=desenvolvimento` (produção = `producao`)  |
| Chave de idempotência aceitava qualquer UUID                                                                  | security            | Corrigido: só UUID v4                                                       |
| CHECK de valores aceitava metade nula (NULL em CHECK passa no SQLite)                                         | database            | Corrigido + teste                                                           |
| Pedido acima do teto virava erro 500                                                                          | database            | Corrigido: recusa com mensagem                                              |
| Rotina LGPD relia pedidos já anonimizados, sem lote, e não limpava "para quando"                              | database / security | Corrigido: índice parcial, lotes de 500, `data_desejada` limpa              |
| Aviso de privacidade antes do envio                                                                           | security            | Corrigido: finalidade, prazo de 90 dias e como pedir para apagar antes      |
| Pedido com telefone/endereço de outra pessoa (Turnstile não prova identidade)                                 | security            | Mitigado pelo limite por telefone; confirmação manual no painel (Fases 3–4) |
| Repetir a chave com outro conteúdo devolve o pedido antigo                                                    | security / database | Aceito: chave é UUID v4 aleatório e a resposta não tem dado pessoal         |

### Fase 3 (10/12/2026) — painel da padaria

Revisões ECC: security-reviewer (0 crítico/alto) e a11y-architect (0 bloqueador). `npm audit --omit=dev`: 0.
77 testes passando (52 do Worker, 19 só do painel).

Autorização em duas camadas: o Cloudflare Access diz **quem** é (e-mail); a tabela `usuarios_admin` diz
**o que** pode (dono: tudo; cozinha: só pedidos). Usuário desativado perde o acesso na hora. Toda alteração
passa por `exigirMesmaOrigem` (CSRF) e vai para `auditoria_admin` (sem dados de cliente e sem token de mesa).

| Achado                                                                | Origem   | Situação                                                                                      |
| --------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| Atalho de desenvolvimento dava "dono" pelo texto do e-mail            | security | Corrigido: papel vem do próprio atalho, que exige `AMBIENTE=desenvolvimento` + localhost      |
| Upload lia o corpo inteiro antes de conferir o tamanho declarado      | security | Corrigido: recusa pelo `Content-Length` antes de ler                                          |
| Conferência de legenda (VTT) rasa; arquivo "poliglota"                | security | Corrigido: cabeçalho WebVTT completo + `/media` com CSP `sandbox`                             |
| Excluir vídeo apagava arquivo ainda usado por outro item              | security | Corrigido: só apaga arquivo sem uso                                                           |
| Itens pausados/cancelados com contraste baixo (opacidade)             | a11y     | Corrigido: cor de fundo própria, texto mantém AA                                              |
| Campos que salvam ao sair sem aviso; Enter não salvava                | a11y     | Corrigido: dica visível e Enter salva                                                         |
| Interruptores com o mesmo nome em todas as linhas                     | a11y     | Corrigido: nome do item no rótulo (leitor de tela)                                            |
| Foco perdido ao excluir e ao mudar status                             | a11y     | Corrigido: volta para o título da seção                                                       |
| Pedido novo chegava em silêncio                                       | a11y     | Corrigido: aviso "N pedido(s) novo(s)"                                                        |
| Contorno de foco cortado, alvos de toque pequenos, título da aba fixo | a11y     | Corrigido                                                                                     |
| Vídeo sem legenda (WCAG 1.2.2)                                        | a11y     | Painel pede confirmação e marca "Sem legenda"; legenda obrigatória fica a critério da padaria |
| Range inválido não vira 416; dois donos podem se bloquear             | security | Aceito (baixo): R2 valida o Range; dono recupera pelo D1                                      |

## Fase 6 · Área do cliente (login com Google)

Revisões ECC (segurança e acessibilidade): nada crítico, alto ou bloqueador.

| Achado                                                   | Nível           | O que foi feito                                               |
| -------------------------------------------------------- | --------------- | ------------------------------------------------------------- |
| Volta do Google sem limite (custa chamada externa)       | Médio           | Limite próprio também em `/google/retorno`                    |
| Login dividia o limite dos pedidos (Wi-Fi compartilhado) | Médio           | Binding separado `LIMITE_LOGIN` (10/min por rede)             |
| Apagar conta: checagem e exclusão separadas (corrida)    | Médio           | Uma operação só, com `NOT EXISTS` de pedido aberto            |
| Chamada ao Google sem tempo limite                       | Baixo           | `AbortSignal.timeout` no token e `timeoutDuration` nas chaves |
| Comparação do `state`                                    | Baixo           | Tempo constante                                               |
| Sessões sem teto por cliente                             | Baixo           | Máximo de 10 aparelhos; as mais antigas saem                  |
| Perfil completado com dados do pedido                    | Baixo (aceito)  | Telefone nunca é usado para login ou recuperação              |
| Foco perdido ao abrir/fechar formulários e ao sair       | Sério (a11y)    | Foco no 1º campo, no título ou em "Entrar com Google"         |
| Erros de endereço e perfil sem ligação ao campo          | Sério (a11y)    | `aria-invalid` + `aria-describedby`, foco no 1º erro          |
| Troca de seção por rádios                                | Moderado (a11y) | Botões com `aria-pressed` e títulos por seção                 |
| `window.confirm` para apagar                             | Moderado (a11y) | Aceito por ora (funciona com leitor de tela)                  |

Princípios mantidos: login só no servidor (PKCE, `state`, `nonce`, `id_token` verificado), cliente identificado
pelo `sub` do Google (não pelo e-mail), sessão em cookie `__Host-` HttpOnly/Secure/Lax com só o hash no banco,
toda alteração exige a mesma origem, e cada cliente só enxerga os próprios dados (testado).
