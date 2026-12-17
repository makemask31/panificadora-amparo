# Cozinha: tela de pedidos e impressora USB

A comanda sai sozinha na impressora térmica USB quando um pedido chega. Não precisa instalar programa nosso:
usa o driver da impressora e o Chrome.

## 1. Impressora (uma vez)

1. Ligue a impressora no USB do computador da cozinha e instale o **driver do fabricante** (Windows).
2. Em **Configurações → Impressoras**, deixe-a como **impressora padrão** e desative
   "Deixar o Windows gerenciar a impressora padrão".
3. Nas preferências da impressora, escolha o papel (80 mm ou 58 mm) e imprima uma página de teste.

## 2. Atalho da tela da cozinha

Crie um atalho na área de trabalho com este destino (troque o domínio):

```
"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --app=https://panificadora-amparo-painel.caioscalari1.workers.dev/admin/#cozinha
```

`--kiosk-printing` faz o Chrome imprimir direto na impressora padrão, sem abrir a janela de impressão.
Use um **usuário do Windows e um perfil do Chrome só para a cozinha** (acrescente
`--user-data-dir="C:\CozinhaAmparo"` ao atalho) e não entre em contas pessoais nesse computador.
Feche todas as janelas do Chrome antes de abrir pelo atalho (a opção só vale quando o Chrome inicia).

## 3. Na tela da cozinha

1. Entre com o e-mail da cozinha (login da Cloudflare). O dono libera o e-mail em **Ajustes → Equipe**.
2. Marque **Imprimir automaticamente neste computador** (só neste; nos outros, deixe desmarcado).
3. Escolha o papel (80 mm ou 58 mm) e toque em **Ativar som** (o navegador exige um clique para tocar).

Cada pedido imprime **uma vez só**, mesmo com duas telas abertas: o sistema reserva a 1ª via para a
primeira tela que pegar o pedido. **Reimprimir** está em cada pedido e fica registrado no histórico.
A tela atualiza a cada 8 segundos.

## Cuidado com as comandas (LGPD)

A comanda leva só o primeiro nome do cliente; telefone e endereço aparecem apenas em pedidos de entrega.
Mesmo assim, **rasgue ou descarte as comandas** no fim do dia, sem deixá-las expostas no balcão.
