# Lina · Hacklab Glina D-8

Este diretório é a raiz do projeto Next.js na Vercel. Configure **Root Directory** como `web` ao importar o repositório.

Demo responsiva da Lina, projeto para o desafio D-8 do Hacklab Glina 2026. Login e Pix são simulados. A demo pública usa `LINA_CHAIN_MODE=sepolia`: depois da confirmação simulada do Pix, um contrato ERC-20 emite as cotas na Sepolia e a API só credita o saldo após validar o recibo on-chain. Em desenvolvimento, `simulation` continua disponível como fallback. O Postgres guarda os pedidos e o hash da emissão.

## Rodar

1. Instale as dependências com `npm ci`.
2. Configure `DATABASE_URL` em `.env.local` ou `.env` com a conexão do banco dedicado à Lina.
3. Configure `OPENAI_API_KEY` no servidor para habilitar perguntas por voz. Ela não deve usar prefixo `NEXT_PUBLIC_` nem ser incluída no APK.
4. Prepare o banco com `npm run db:migrate`.
5. Rode `npm run build` e `npm start -- --port 3108`.
6. Em outro terminal, rode `npm run test:e2e`.

Os áudios da Lina são respostas fixas, geradas com `npm run voice:generate` e incluídas no web e no Android. O microfone só aparece depois da entrada na carteira. Ao perguntar, o app envia uma gravação curta ao servidor; ele solicita a transcrição à OpenAI e compara a pergunta, por embeddings (`text-embedding-3-small`) e um limiar, com frases de exemplo de cada intenção (`web/lib/voice-quick.js`), de modo que jeitos diferentes de perguntar caiam na mesma resposta; se nenhuma passar do limiar, o modelo escolhe um ID entre as respostas permitidas para aquele contexto e estado da tela. Perguntas gerais ("o que posso fazer aqui?") recebem a ajuda da tela e "como compro cotas?" aponta para **Investir**. Enquanto a Lina fala o trecho "toque em Investir" ou "Gerar Pix", o botão correspondente brilha só naquele intervalo (intervalos gerados a partir do alinhamento da fala no web e no Android). O modelo não gera fala livre nem executa operações: compras, Pix, resgates e transferências continuam dependendo dos botões da tela. A gravação fica temporariamente no cliente e não é persistida; a chave da OpenAI permanece no servidor.

Visão geral, catálogo e passos para adicionar respostas: [docs/VOZ.md](../docs/VOZ.md).

## Publicar na Vercel

Importe o repositório e configure `web/` como **Root Directory**. Adicione `DATABASE_URL` com a conexão do Postgres dedicado à demo e `OPENAI_API_KEY` como variável de ambiente privada do projeto Vercel. O GitHub Actions executa `npm run db:migrate` em cada push para `main`, usando o segredo `LINA_DATABASE_URL_POOLED`; o workflow também pode ser iniciado manualmente.

## Testar a jornada

1. Em uma sessão nova, entre como Luiza Moya, escolha duas cotas do Tesouro dos EUA e gere o Pix. Volte à carteira para ver o pedido aguardando confirmação e abra o mesmo pedido para simular o pagamento.
2. Com o Pix recebido, confira que o saldo ainda é zero. Consulte o registro para receber as cotas e abrir o recibo da compra. Se a rede cair antes da consulta, restabeleça a conexão e retome o mesmo pedido pela carteira. O mesmo vale se a pessoa fechar o app em “Consultando o registro” (espera de até 60 s): ao voltar, abra o pedido na carteira e toque em “Consultar registro”; a sessão precisa ainda estar válida. Coberto por `scripts/verify-abandon.mjs` (parte de `npm run test:e2e`): a requisição é abortada, o pedido continua salvo e a nova consulta registra uma única vez.
3. Selecione **Resgatar cotas**. É possível resgatar de uma cota até o saldo disponível. Revise a quantidade, o valor estimado e o destino do Pix antes de autorizar. Em um resgate parcial, o restante permanece na carteira. O recibo da compra e o comprovante do resgate ficam disponíveis no histórico. Na demo pública Sepolia, o Pix do resgate é simulado, mas as cotas são queimadas de verdade: o passo “Liberar Pix” só credita o Pix depois da queima, e o comprovante mostra o link da transação.

## Emissão na Sepolia

`LinaShare` não é uma plataforma externa: é o contrato inteligente da Lina, escrito por nós em Solidity, usando a implementação ERC-20 da OpenZeppelin. Ele é implantado na Ethereum Sepolia, uma rede de teste. O contrato cria cotas fictícias e impede emitir duas vezes para o mesmo ID de pedido. A compra pública já foi demonstrada na Sepolia em 2 de dezembro de 2026; use `LINA_CHAIN_MODE=sepolia` após configurar as variáveis abaixo no ambiente de execução.

Os diagramas da compra e do resgate estão na [página principal do repositório](../README.md#como-a-compra-funciona). O significado de cada variável de ambiente está no [glossário](../GLOSSARIO.md).

O saldo dos tokens fica registrado no contrato na Sepolia. O Postgres guarda o pedido, seu estado e o hash da transação. O Pix desta demonstração é simulado; nenhum dinheiro real é movimentado.

1. Configure `LINA_SEPOLIA_RPC_URL` e `LINA_ISSUER_PRIVATE_KEY` no `.env.local`. A chave é do emissor operacional do token e deve conter apenas ETH de teste. Nunca use chave de produção ou adicione o arquivo `.env` ao Git.
2. Rode `npm run chain:deploy`. O comando compila e publica o contrato na Sepolia e imprime o endereço, bloco e hash da transação.
3. Configure `LINA_SHARE_CONTRACT_ADDRESS` e `LINA_CONTRACT_DEPLOY_BLOCK` com o endereço e bloco informados pelo deploy. Não é preciso configurar uma carteira de destino: cada perfil de cada sessão ganha o seu endereço on-chain, derivado de forma determinística.
4. Rode `npm run db:migrate` para adicionar o hash da transação ao registro de pedidos e defina `LINA_CHAIN_MODE=sepolia`.

Cada pedido vira uma chave única on-chain derivada do UUID. A API só marca as cotas como registradas depois de confirmar o recibo, o evento do contrato, a carteira e a quantidade. Se a resposta da API se perder depois da mineração, consultar de novo recupera o evento original e não emite novamente. O recibo inclui o link para o Etherscan Sepolia.

O contrato limita a emissão total a 100 cotas fictícias. Antes de gerar o Pix, a API consulta o saldo de emissão da rede e reserva as cotas de pedidos em andamento; ao atingir o teto, informa que a demonstração esgotou as cotas. Para reabrir a emissão, publique um novo contrato e atualize endereço e bloco de deploy. Cada sessão pode criar até cinco pedidos ativos; um Pix aguardando há mais de uma hora expira e não pode ser confirmado. O backend serializa operações do emissor com uma trava persistente no Postgres. O hash da transação é salvo após o envio e antes de esperar a confirmação. A recuperação do hash consulta primeiro o recibo conhecido; se o backend perdeu o hash, retoma a busca por evento em páginas persistidas. O plano gratuito RPC da Alchemy aceita buscas `eth_getLogs` de até 10 blocos; configure `LINA_RPC_LOG_BLOCK_RANGE=10` ou use o limite documentado do seu provedor. Configure `LINA_ISSUER_MIN_BALANCE_WEI` para preservar uma reserva de ETH de teste além do custo estimado da transação.

Na demo pública Sepolia, a compra da Luiza emite cotas para a carteira on-chain da Luiza e o recibo tem hash verificável. Cada perfil de cada sessão tem o seu endereço (derivado de `sessão + perfil`, sem chave privada); só o emissor, dono do contrato, move as cotas. A transferência entre perfis usa `transferOrder` e o resgate usa `redeemOrder`, ambos idempotentes por ID (um ID repetido reverte no contrato), com hash salvo e retomada do mesmo pedido. Uma transferência fica `pending` (reservando saldo e limite de quem envia) até a transação confirmar; só então a pessoa de destino a recebe. O contrato impõe o limite de 5 cotas por carteira por dia de Brasília, somando transferências e queimas, e o servidor confere o mesmo limite. Sem cotas ou limite on-chain, a operação é recusada e as cotas permanecem ou voltam. O Pix de entrada e o de resgate são simulados. A recuperação continua disponível apenas no modo de simulação. Ainda não há contas Safe, passkeys para autorizar transações, ERC-4337/paymaster nem módulo de recuperação on-chain; o gás é pago pela chave do emissor.

Os dados de compra, saldo e resgate ficam isolados por sessão do navegador. Alternar entre Luiza e a pessoa de confiança é apenas uma conveniência de demonstração, sem credenciais independentes; não use esses perfis como carteira privada. A ADR 0001 exige Safe e passkeys independentes antes de tratar essas identidades como contas autenticadas.

## Validação

- Em 4 de dezembro de 2026: `verify.mjs` (E2E em Sepolia, com passkey de software), `verify-chain.mjs` (transferência única com confirmação duplicada e queima) e `verify-passkey.mjs` (assinatura obrigatória e recusas) passaram; tempos em [../docs/entrega/TEMPO.md](../docs/entrega/TEMPO.md).
- Execução E2E local em 2 de dezembro de 2026: **aprovada em 11,54 s** no modo `simulation`, contra o Postgres Neon. Esse tempo mede a sequência HTTP automatizada do login ao recibo; não é uma cronometragem manual da interface.
- O E2E verificou que Pix sem confirmação não registra cotas, que o mesmo pedido continua disponível ao recarregar a carteira, que confirmações concorrentes registram uma única compra no banco, além de resgate parcial, idempotência e concorrência de saldo. A indisponibilidade controlada de RPC ainda não faz parte deste script.
- Em 2 de dezembro de 2026, o Playwright percorreu uma compra na demo pública em modo Sepolia: Pix simulado, emissão ERC-20, recibo e transação verificável no [Etherscan](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365). O badge Sepolia aponta para essa evidência.
- A primeira emissão teve confirmação de rede atrasada; a consulta repetida do mesmo pedido recuperou o recibo sem pagar de novo nem emitir outra cota. O plano gratuito do RPC limita a busca de eventos a dez blocos; a recuperação agora lê o recibo por hash e percorre mais páginas por tentativa.
- A execução local validou também a alternância entre os dois perfis demonstrativos e o limite exibido. Os perfis compartilham a mesma sessão e não validam conta independente, Safe/passkey, transferência em Sepolia nem saga on-chain.
- O script HTTP cobre idempotência de emissão e estados anteriores; os testes de falha de RPC, rollback, concorrência on-chain, resgate e recuperação descritos na ADR ainda precisam ser implementados e executados. [Script de validação](scripts/verify.mjs)

Escopo e critérios. [Catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22)
