# Lina · Hacklab Glina D-8

Este diretório é a raiz do projeto Next.js na Vercel. Configure **Root Directory** como `web` ao importar o repositório.

Demo responsiva da Lina, projeto para o desafio D-8 do Hacklab Glina 2026. Login, Pix, registro de cotas e resgate são simulados. O Postgres guarda compras e resgates por sessão e determina o saldo.

## Rodar

1. Instale as dependências com `npm ci`.
2. Configure `DATABASE_URL` em `.env.local` ou `.env` com a conexão do banco dedicado à Lina.
3. Prepare o banco com `npm run db:migrate`.
4. Rode `npm run build` e `npm start -- --port 3108`.
5. Em outro terminal, rode `npm run test:e2e`.

## Testar a jornada

1. Em uma sessão nova, entre como Luiza Moya, escolha duas cotas do Tesouro dos EUA e gere o Pix. Volte à carteira para ver o pedido aguardando confirmação e abra o mesmo pedido para simular o pagamento.
2. Com o Pix recebido, confira que o saldo ainda é zero. Consulte o registro para receber as cotas e abrir o recibo da compra. Se a rede cair antes da consulta, restabeleça a conexão e retome o mesmo pedido pela carteira.
3. Selecione **Resgatar cotas**. É possível resgatar de uma cota até o saldo disponível. Revise a quantidade, o valor estimado e o destino do Pix antes de autorizar. Em um resgate parcial, o restante permanece na carteira. O recibo da compra e o comprovante do resgate ficam disponíveis no histórico.

## Validação

- Em 2 de dezembro de 2026, um teste automatizado no navegador levou **4,6 segundos** da confirmação do login à exibição do recibo. A execução começou com o perfil fictício pronto e incluiu voltar à carteira e retomar o pedido após recarregar a página.
- Em outra execução no navegador, a consulta do registro falhou com a rede desligada. Depois da reconexão, o mesmo pedido foi retomado e o recibo foi exibido.
- O teste HTTP verifica que o saldo fica zerado antes do registro e que duas confirmações do mesmo pedido geram uma única emissão. Também cobre resgate parcial, repetição com o mesmo ID, saldo insuficiente e resgates simultâneos. [Script de validação](scripts/verify.mjs)
- Limitação observada no resgate web. Se a quantidade mudar enquanto a autorização está em andamento, o resgate pode ser registrado e a tela de confirmação ficar vazia. Recarregue a carteira para consultar o comprovante no histórico.

Escopo e critérios. [Catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22)
