# Lina · Hacklab Glina D-8

[![Build web](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml)
[![Build Android](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml)
[![Sepolia](https://img.shields.io/badge/Sepolia-emiss%C3%A3o%20demonstrada-627eea)](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365)
[![API E2E](https://img.shields.io/badge/API%20E2E-passou%20%28Sepolia%29%20%7C%2004--12--2026-168b75)](web/README.md#validacao)
[![Stack](https://img.shields.io/badge/stack-Next.js%20%7C%20Kotlin%20%7C%20Postgres%20%7C%20Sepolia-174d42)](web/README.md)

**Do Pix à cota, sem instalar carteira nem entender blockchain.**

- **Experimente:** [demo web sem cadastro](https://linahacklabd8.vercel.app/) ou [app Android](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk).
- **Confira na Sepolia:** emissão das cotas e queima no resgate, com recibos verificáveis.
- **Entenda o escopo:** cotas fictícias e Pix simulado; nenhum dinheiro real é movimentado.

## O que a demo entrega

- **Compra clara:** Pix aguardando → Pix recebido → cotas registradas, com saldo atualizado só após a emissão e recibo com link da transação.
- **Falhas sem compra duplicada:** Pix não confirmado não emite; queda de rede retoma o pedido; confirmação repetida emite uma vez. Em “Consultando o registro” dá para fechar o app e voltar depois: o pedido e o hash da transação ficam salvos no servidor, e consultar de novo retoma o mesmo pedido, sem novo Pix e sem nova emissão.
- **Resgate conferível:** quantidade, estimativa e destino antes da autorização; queima na Sepolia antes do Pix simulado de saída.
- **Transferência protegida:** cotas entre Luiza e sua pessoa de confiança, com limite contratual de 5 cotas por carteira por dia para transferências e resgates.
- **Acesso simples:** toque em **Criar minha carteira**, escreva só o nome e o aparelho cria a passkey, sem senha nem frase secreta e sem cadastro. Ao voltar, **Continuar como seu nome** reabre a carteira salva no aparelho. Passkey por operação na web e no Android e ajuda por voz opcional.

**Provas para a banca:**

- [Emissão verificável na Sepolia](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365)
- [Tempo do login ao recibo](docs/entrega/TEMPO.md)
- [Testes e limites da demo](LIMITATIONS.md)

## Ajuda por voz (opcional)

- Depois de entrar, toque no microfone e pergunte, por exemplo, "como compro cotas?". A Lina responde com **áudio pré-gravado** e faz brilhar o botão a tocar.
- A IA (OpenAI) só transcreve e **escolhe uma resposta fixa** de um catálogo fechado; não gera fala livre e **não executa compra, Pix, resgate nem transferência**. Sem `OPENAI_API_KEY`, a voz fica desligada e o app segue normal.
- [Como funciona, catálogo e configuração](docs/VOZ.md).

## Como a compra funciona

- Luiza escolhe a quantidade; o pedido aguarda o Pix simulado. **Sem confirmação do Pix, não há emissão.**
- Após “Pix recebido”, a API emite as cotas ERC-20 na Sepolia. O mesmo pedido pode ser retomado após falha de rede; confirmações repetidas não duplicam a emissão.
- Só após a confirmação on-chain o saldo aumenta e o recibo mostra o hash da transação.

## Como o resgate funciona

- Luiza escolhe de uma cota até seu saldo e confere **quantidade, valor estimado e destino** antes de autorizar. As cotas ficam reservadas e podem ser liberadas ao cancelar.
- Ao liberar o Pix, `redeemOrder` queima as cotas na Sepolia. O ID do resgate impede queima duplicada e permite retomar o pedido após falha de rede.
- O Pix simulado é creditado **após a queima**; o comprovante liga à transação. Se faltar saldo on-chain, a reserva volta ao saldo disponível.

[Diagramas de sequência da compra e do resgate](docs/FLUXOS.md).

## O que é real e o que é simulado

- **Na Sepolia:** emissão ERC-20 ([transação de exemplo](https://sepolia.etherscan.io/tx/0xd1ff4b51a4a9862012c55fd9cb6a58374026c226e15dd09e69eb8e24ad970365)), transferência entre perfis (`transferOrder`) e queima no resgate (`redeemOrder`). O contrato limita transferências e resgates a **5 cotas por carteira por dia de Brasília**.
- **Carteiras:** cada perfil da sessão recebe endereço determinístico, sem chave privada própria. O emissor envia as transações e o saldo exibido acompanha o saldo on-chain.
- **Simulados:** Pix de entrada e saída e recuperação da conta; nenhum dinheiro real circula.
- **Passkeys:** assinatura WebAuthn vinculada à operação, quantidade e sessão autoriza compra, transferência e resgate; o servidor guarda apenas a chave pública. A criação e o uso da passkey foram confirmados na web e em aparelhos Android reais; a jornada completa de resgate e transferência no Android ainda não foi percorrida em aparelho. PIN ou biometria também desbloqueiam a sessão salva. O perfil demo entra sem cadastro.

## Cobertura do D-8 por nível

| Nível | O que a banca consegue ver | Situação |
|---|---|---|
| **Fácil** | Compra com Pix simulado, estados e recibo; resgate em português. | Navegável na web e no Android. |
| **Médio** | Emissão ERC-20 e recibo verificável. | Emissão e queima demonstradas na Sepolia. |
| **Difícil** | Transferência, limite diário e resgate on-chain, com gás pago pelo emissor. | Recuperação simulada; Safe, ERC-4337, contas independentes e recuperação on-chain pendentes. |

[Limitações](LIMITATIONS.md) · [Catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22)

## Código e documentação

- **Web:** Next.js, API e Postgres Neon; [setup e validação](web/README.md).
- **Android:** Kotlin e Jetpack Compose, com a mesma API; [instalação e desenvolvimento](android/README.md).
- **Referências:** [arquitetura](docs/adr/0001-smart-account-and-redemption-saga.md), [ajuda por voz](docs/VOZ.md) e [glossário de variáveis](GLOSSARIO.md).

## Validação

Em 4/12/2026, a API da demo Sepolia levou **14,5 s de mediana** do login ao recibo (10,3–21,1 s; 3 execuções; passkey de software, sem tempo do toque humano). Passaram o E2E (`npm run test:e2e`, que inclui [o app fechado durante a consulta do registro](web/scripts/verify-abandon.mjs)), a [prova na rede](web/scripts/verify-chain.mjs) e a [prova de passkey](web/scripts/verify-passkey.mjs). [Medição e reprodução](docs/entrega/TEMPO.md).

## Uso de IA

**Especificações:** criação manual pelo time. **Código e revisão:** Claude Sonnet 5.5 e OpenAI Sol 6/6.1. **Voz opcional:** OpenAI; detalhes na [declaração de uso de IA](docs/entrega/USO-DE-IA.md).

## Créditos e licença

**Imagens:** adaptações das [poses da Lina, da Glina](https://www.hacklabglina.com/#lina), disponibilizadas para projetos do Hacklab. **Licença do material original do repositório:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br). Imagens da Glina e dependências seguem seus próprios termos.
