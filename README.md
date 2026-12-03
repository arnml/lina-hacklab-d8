# Lina · Hacklab Glina D-8

[![Build web](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml)
[![Build Android](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml)
[![Sepolia](https://img.shields.io/badge/Sepolia-emiss%C3%A3o%20demonstrada-627eea)](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365)
[![API E2E](https://img.shields.io/badge/API%20E2E-passou%20%28simulation%29%20%7C%2002--12--2026-168b75)](web/README.md#validacao)
[![Stack](https://img.shields.io/badge/stack-Next.js%20%7C%20Kotlin%20%7C%20Postgres%20%7C%20Sepolia-174d42)](web/README.md)

A Lina responde ao desafio **“Do Pix à cota em 60 segundos”** com uma compra simples e emissão de cotas verificável na Ethereum Sepolia.

**[Abrir a demo web](https://linahacklabd8.vercel.app/)** · [Baixar o app Android](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk)

Há dois perfis prontos para a demonstração: Luiza Moya e sua pessoa de confiança. Eles compartilham a sessão demonstrativa; não são contas autenticadas independentes.

## Como a compra funciona

- **Escolha:** Luiza informa quantas cotas quer comprar e a Lina cria um pedido, inicialmente aguardando o Pix.
- **Pagamento:** ela confirma o Pix simulado; o pedido passa para “Pix recebido”. Sem essa confirmação, nenhuma emissão é solicitada.
- **Emissão:** Luiza continua o mesmo pedido e a API envia a transação para a Sepolia, onde o contrato ERC-20 emite as cotas para a carteira demonstrativa.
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
    Chain->>Token: Emite cotas para a carteira demo
    Chain-->>API: Confirma recibo e evento
    API->>DB: Salva hash e registra as cotas
    API-->>App: Devolve recibo com link de conferência
```

## O que é real e o que é simulado

- **Sepolia:** a compra de Luiza emite cotas ERC-20 de teste. [Conferir transação](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365).
- **Simulação:** Pix, transferências e resgates. No modo Sepolia, saídas atualizam o saldo disponível da demonstração, mas não movimentam tokens nem dinheiro real. A recuperação só está disponível no modo de simulação.
- **Android:** PIN do aparelho ou biometria desbloqueia a sessão salva, que volta a ficar bloqueada ao sair do app; ainda não é uma passkey para autorizar transações. O primeiro acesso com perfil demo continua sem autenticação.

## Cobertura do D-8 por nível

| Nível | O que a banca consegue ver | Situação |
|---|---|---|
| **Fácil** | Demo sem cadastro, compra com Pix simulado, estados do pedido e recibo; revisão do resgate em português. | Fluxo navegável na web e no Android. |
| **Médio** | Emissão das cotas como ERC-20 na rede de teste, com recibo conferível. | Compra da Luiza demonstrada na Sepolia. |
| **Difícil** | Transferência, limite diário, recuperação por pessoa de confiança e saga de resgate aparecem como jornadas simuladas. | Safe/passkeys, gás patrocinado, contas independentes e execução/verificação on-chain ainda não estão implementados. |

Além da compra com emissão verificável, a Lina apresenta jornadas de transferência, limite diário, recuperação por pessoa de confiança e resgate. Veja o que já funciona e os limites da demonstração em [Limitações](LIMITATIONS.md), com contexto no [catálogo oficial D-8, páginas 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22) e no [ADR da conta inteligente e saga de resgate](web/docs/adr/0001-smart-account-and-redemption-saga.md).

## Código e documentação

- `web/`: Next.js, API e Postgres Neon.
- `android/`: Kotlin e Jetpack Compose, usando a mesma API.

[Web: setup e validação](web/README.md) · [Android: instalar e desenvolver](android/README.md) · [Arquitetura](web/docs/adr/0001-smart-account-and-redemption-saga.md) · [Design e Figma](design/README.md)

## Validação

Em 2 de dezembro de 2026, o fluxo HTTP automatizado passou em **11,54 s** no modo de simulação. Esse tempo mede a API automatizada, não uma cronometragem manual da interface. A emissão Sepolia tem um [recibo verificável no Etherscan](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365).

## Uso de IA

- Claude Sonnet 5.5 auxiliou na implementação e manutenção do código, conforme os créditos de coautoria no histórico.
- OpenAI Codex auxiliou na revisão de código, nos testes da demonstração e na documentação.
