# Lina · Hacklab Glina D-8

[![Build web](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml)
[![Build Android](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml)
[![Sepolia](https://img.shields.io/badge/Sepolia-emiss%C3%A3o%20demonstrada-627eea)](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365)
[![API E2E](https://img.shields.io/badge/API%20E2E-passou%20%28Sepolia%29%20%7C%2004--12--2026-168b75)](web/README.md#validacao)
[![Stack](https://img.shields.io/badge/stack-Next.js%20%7C%20Kotlin%20%7C%20Postgres%20%7C%20Sepolia-174d42)](web/README.md)

A Lina responde ao desafio **“Do Pix à cota em 60 segundos”** com uma compra simples, emissão de cotas verificável na Ethereum Sepolia e um **resgate que queima as cotas de verdade** na rede de teste.

**[Abrir a demo web](https://linahacklabd8.vercel.app/)** · [Baixar o app Android](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk)

Há dois perfis prontos para a demonstração: Luiza Moya e sua pessoa de confiança. Eles compartilham a sessão demonstrativa; não são contas autenticadas independentes.

## Como a compra funciona

- **Escolha:** Luiza informa quantas cotas quer comprar e a Lina cria um pedido, inicialmente aguardando o Pix.
- **Pagamento:** ela confirma o Pix simulado; o pedido passa para “Pix recebido”. Sem essa confirmação, nenhuma emissão é solicitada.
- **Emissão:** Luiza continua o mesmo pedido e a API envia a transação para a Sepolia, onde o contrato ERC-20 emite as cotas para a carteira on-chain da Luiza.
- **Recibo e saldo:** após confirmar a transação, a Lina salva o hash, registra as cotas e mostra o recibo com link para conferência. O saldo só aumenta depois dessa confirmação.

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina
    participant API as API da Lina
    participant DB as Postgres
    participant Pix as Pix simulado
    participant Chain as Ethereum Sepolia
    participant Token as Contrato ERC-20 LinaShare

    Luiza->>App: Escolhe quantas cotas comprar
    App->>API: Cria pedido
    API->>DB: Salva pedido aguardando Pix
    Luiza->>App: Confirma o pagamento simulado
    App->>API: Registra confirmação do Pix
    API->>DB: Atualiza pedido para Pix recebido
    Luiza->>App: Continua o mesmo pedido
    App->>API: Solicita registro das cotas
    API->>Chain: Envia transação com ETH de teste
    Chain->>Token: Emite cotas para a carteira da Luiza
    Chain-->>API: Confirma recibo e evento
    API->>DB: Salva hash e registra as cotas
    API-->>App: Devolve recibo com link de conferência
```

## Como o resgate funciona

- **Escolha:** Luiza escolhe de uma cota até o saldo disponível e vê quantidade, valor estimado e destino do Pix antes de autorizar.
- **Reserva e conferência:** ao confirmar, as cotas ficam reservadas; ela ainda pode cancelar e recebê-las de volta.
- **Queima on-chain:** ao liberar o Pix, a API chama `redeemOrder` no contrato. As cotas são **queimadas** na Sepolia e o supply cai. Cada resgate tem um ID único: repetir a confirmação não queima duas vezes, e se a rede cair o mesmo pedido é retomado.
- **Pix e comprovante:** só depois da queima o Pix simulado é creditado. O comprovante mostra o link da transação de queima. Se a carteira da demonstração não tiver cotas, o resgate falha e as cotas voltam ao saldo.

```mermaid
sequenceDiagram
    actor Luiza
    participant App as Lina
    participant API as API da Lina
    participant DB as Postgres
    participant Chain as Ethereum Sepolia
    participant Token as Contrato ERC-20 LinaShare
    participant Pix as Pix simulado

    Luiza->>App: Escolhe quantas cotas resgatar
    App->>API: Cria resgate com ID único
    API->>DB: Reserva as cotas (locked)
    Luiza->>App: Confere e libera o Pix
    App->>API: Continua o mesmo resgate
    API->>DB: Marca queima em andamento (burning)
    API->>Chain: Envia redeemOrder com ETH de teste
    Chain->>Token: Queima as cotas da carteira do perfil
    Chain-->>API: Confirma recibo e evento
    API->>DB: Salva hash da queima
    API->>Pix: Credita o Pix simulado
    API-->>App: Comprovante com link da queima
```

## O que é real e o que é simulado

- **Sepolia:** a compra de Luiza emite cotas ERC-20 de teste. [Conferir transação](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365).
- **Sepolia (resgate):** a queima das cotas resgatadas é on-chain, com `redeemOrder`, idempotente por resgate e com link de conferência no comprovante.
- **Sepolia (transferência):** transferir cotas para a pessoa de confiança move as cotas entre as duas carteiras on-chain com `transferOrder`, idempotente por transferência. O contrato aplica o limite diário de 5 cotas por carteira (dia de Brasília), somando transferências e resgates.
- **Carteira por perfil:** cada perfil de cada sessão tem o seu próprio endereço na Sepolia, derivado de forma determinística e sem chave privada; só o emissor, dono do contrato, move as cotas, por meio das funções de pedido. O saldo on-chain bate com o saldo mostrado.
- **Simulação:** Pix de entrada e de saída e recuperação (só no modo de simulação). Nenhum dinheiro real é movimentado.
- **Variáveis:** o significado de cada variável de ambiente está no [glossário](GLOSSARIO.md).
- **Passkey:** compra, transferência e resgate só avançam com uma assinatura WebAuthn do aparelho (digital, rosto ou PIN) sobre aquela operação exata; a assinatura não vale para outra quantidade, outra operação ou outra sessão, e não se repete numa compra. O servidor guarda só a chave pública. Isso vale na web e no Android (Credential Manager, com `assetlinks.json` publicado). A transação on-chain ainda é enviada pelo emissor.
- **Android:** PIN do aparelho ou biometria também desbloqueia a sessão salva, que volta a ficar bloqueada ao sair do app. A passkey no Android compila e conversa com o servidor, mas só foi confirmada de ponta a ponta na web; num aparelho sem conta Google o sistema só oferece criar a passkey em outro aparelho. O primeiro acesso com perfil demo continua sem autenticação.

## Cobertura do D-8 por nível

| Nível | O que a banca consegue ver | Situação |
|---|---|---|
| **Fácil** | Demo sem cadastro, compra com Pix simulado, estados do pedido e recibo; revisão do resgate em português. | Fluxo navegável na web e no Android. |
| **Médio** | Emissão das cotas como ERC-20 na rede de teste, com recibo conferível. | Compra da Luiza demonstrada na Sepolia; resgate com queima on-chain e comprovante conferível. |
| **Difícil** | Transferência, limite diário e saga de resgate rodam on-chain, com carteira por perfil, limite imposto pelo contrato e emissor patrocinando o gás; a recuperação por pessoa de confiança segue simulada. | Safe/passkeys, ERC-4337/paymaster, contas independentes e recuperação on-chain ainda não estão implementados. |

Além da compra com emissão verificável, a Lina apresenta jornadas de transferência, limite diário, recuperação por pessoa de confiança e resgate. Veja o que já funciona e os limites da demonstração em [Limitações](LIMITATIONS.md), com contexto no [catálogo oficial D-8, páginas 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22) e no [ADR da conta inteligente e saga de resgate](web/docs/adr/0001-smart-account-and-redemption-saga.md).

## Código e documentação

- `web/`: Next.js, API e Postgres Neon.
- `android/`: Kotlin e Jetpack Compose, usando a mesma API.

[Web: setup e validação](web/README.md) · [Android: instalar e desenvolver](android/README.md) · [Arquitetura](web/docs/adr/0001-smart-account-and-redemption-saga.md) · [Design e Figma](design/README.md)

## Validação

Em 4 de dezembro de 2026, contra a demo publicada em modo Sepolia, do login ao recibo a API levou **14,5 s de mediana (mínimo 10,3 s, máximo 21,1 s)** em 3 execuções, com uma passkey de software; o toque humano na digital não entra. Detalhes e como repetir em [docs/entrega/TEMPO.md](docs/entrega/TEMPO.md). O E2E completo (`npm run test:e2e`), a prova na rede (`scripts/verify-chain.mjs`) e a prova de passkey (`scripts/verify-passkey.mjs`) passaram nesse dia. A emissão Sepolia tem um [recibo verificável no Etherscan](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365).

## Uso de IA

Declaração completa (rascunho em revisão): [docs/entrega/USO-DE-IA.md](docs/entrega/USO-DE-IA.md). Pitch: [docs/entrega/PITCH.md](docs/entrega/PITCH.md).

- Claude Sonnet 5.5 auxiliou na implementação e manutenção do código, conforme os créditos de coautoria no histórico.
- OpenAI Codex auxiliou na revisão de código, nos testes da demonstração e na documentação.
