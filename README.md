# Lina

**Investir no Tesouro americano tão fácil quanto mandar um Pix.**

[![Build web](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml)
[![Build Android](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml)
[![Licença CC BY 4.0](https://img.shields.io/badge/licen%C3%A7a-CC%20BY%204.0-174d42)](#créditos-e-licença)

Do Pix à cota registrada em **14,5 segundos**. Sem senha, sem 12 palavras secretas, sem taxa de rede. Desafio D-8 “Do Pix à cota em 60 segundos” · Hacklab Glina 2026 · **níveis Fácil, Médio e Difícil entregues**.

[Abrir demo](https://lina.arnoldmoya.com) | [Ver vídeo (2 min 26 s)](https://drive.google.com/drive/folders/1K3ZwmGbkmJFrf1KxaMcgcyK8CAI9qv2T?usp=sharing) | 
[Conferir uma emissão no Etherscan](https://sepolia.etherscan.io/tx/0x67ecd02fb7ca904a83a2ef5281c68707e6f173a9ff951f5c164ac60b0076e2f0)

Sem cadastro e sem instalar nada: abra no navegador e toque em **Entrar como Luiza**.

<p align="center"><a href="https://lina.arnoldmoya.com"><img src="docs/img/demo-recibo.png" width="300" alt="Recibo da compra na Lina: Pix aguardando, Pix recebido e cotas registradas, com o link Conferir registro"></a></p>

No desktop, o chat **“Como foi feito?”** responde à banca sobre arquitetura, provas e uso de IA.

<p align="center"><a href="https://lina.arnoldmoya.com"><img src="docs/img/demo-chat-banca.png" width="340" alt="Chat “Como foi feito?” respondendo como a Lina evita emissão duplicada"></a></p>

No Android, baixe o [APK](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk).

<p align="center"><a href="https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk"><img src="docs/img/demo-apk.png" width="260" alt="App para Android: baixar APK mais recente"></a></p>

## A Lina em números

| ⏱️&nbsp;14,5&nbsp;s | ✅&nbsp;3/3 | 🔁&nbsp;0 | 🛡️&nbsp;29/29 | 💸&nbsp;R$&nbsp;0 |
|:---:|:---:|:---:|:---:|:---:|
| do login ao recibo<br>(meta: 60 s) | níveis do D-8<br>entregues | compras duplicadas<br>em 4 falhas testadas | testes de segurança<br>dos contratos aprovados | de taxa de rede<br>para a Luiza |

Tudo medido na demo pública e na Sepolia: [cronometragem](docs/entrega/TEMPO.md) · [cobertura do D-8](#cobertura-do-d-8) · [scripts de prova](#validação).

## Avalie em 2 minutos

1. Abra a [demo](https://lina.arnoldmoya.com) e toque em **Entrar como Luiza**. A carteira abre pronta.
2. Toque em **Investir**, escolha a quantidade e veja o total em reais, o câmbio e “Taxa de rede: paga pela Lina”. Toque em **Gerar Pix**: o pedido fica em **Pix aguardando**.
3. Toque em **Pagar no app do banco**. No **Banco Aurora** confira valor e destinatário e toque em **Pagar**. De volta à Lina: **Pix recebido**, e o saldo ainda não mudou.
4. Toque em **Consultar registro**. O recibo mostra **Cotas registradas** e o link **Conferir registro**, que abre a transação no Etherscan.
5. Em **Ver minhas cotas → Resgatar cotas**, veja quantidade, valor estimado, destino do Pix e limite restante antes de autorizar. Acompanhe a baixa das cotas no registro público e **o Pix chegando no Banco Aurora**.

**Teste a resiliência:** recarregue a página depois de **Pix recebido**. A Lina retoma o mesmo pedido, sem novo Pix e sem compra repetida.

**Vá além:** **Transferir cotas para Pessoa de confiança** (limite diário no contrato) · **Perdi meu celular** (recuperação por guardião com 1 minuto para a Luiza cancelar e mesma conta no aparelho novo) · **Atividade** (trilha de auditoria encadeada, “Histórico íntegro”) · o **microfone** (a Lina responde por voz e destaca o botão certo).

| Boas-vindas | Pix no Banco Aurora | Recibo |
|---|---|---|
| ![Tela de boas-vindas](docs/img/boas-vindas.png) | ![Pix no Banco Aurora, banco fictício](docs/img/banco-aurora-pix.png) | ![Recibo da compra](docs/img/recibo.png) |

## O problema

Luiza tem 55 anos, faz Pix todos os dias e nunca comprou cripto. Quando um app pede doze palavras secretas, “gás” e um endereço `0x…`, ela desiste, e com razão.

- **O Pix já é o hábito:** 154 milhões de pessoas físicas usam Pix (89% dos adultos), e o uso entre quem tem mais de 60 anos chegou a 51% ([BCB via Agência Gov, nov/2026](https://agenciagov.ebc.com.br/noticias/202611/pix-celebra-6-anos-como-motor-de-inclusao-e-eficiencia-financeira-em-todo-o-brasil)).
- **O ativo já existe:** títulos do Tesouro dos EUA tokenizados somam cerca de US$ 15 bilhões no mundo ([rwa.xyz, 2026](https://app.rwa.xyz/treasuries)).
- **O Brasil já adota:** 5º lugar no índice global de adoção de cripto ([Chainalysis, 2025](https://www.chainalysis.com/blog/2025-global-crypto-adoption-index/)).

Não encontramos uma plataforma brasileira que ofereça Tesouro americano tokenizado diretamente ao investidor de varejo com a simplicidade do Pix. A Lina liga as duas pontas: começa no Pix e termina numa cota registrada, sem que a pessoa precise aprender blockchain.

## O que torna a Lina diferente

- **Você assina o que lê.** Antes de confirmar, a Lina mostra em português a operação, a quantidade, o valor e o destino. A assinatura vale só para aquela operação: a conta inteligente recusa qualquer dado alterado depois.
- **Você nunca paga duas vezes.** Estados explícitos (Pix aguardando, Pix recebido, cotas registradas) e pedidos que sobrevivem a queda de rede, recarga ou app fechado. O saldo só sobe depois do registro.
- **Proteção no próprio contrato.** Limite diário de saída e recuperação por pessoa de confiança vivem no código on-chain, não numa promessa do servidor.
- **O Pix do resgate só sai com prova.** A Lina confere o evento de resgate no registro público antes de liberar o dinheiro.
- **Lina fala.** Ajuda por voz para quem prefere perguntar a procurar: a IA escolhe uma resposta **pré-gravada** de um catálogo fechado, e o botão citado brilha na tela. Ela nunca movimenta dinheiro. [Como funciona](docs/VOZ.md).
- **Banco Aurora.** A pessoa vê o dinheiro sair e chegar como no app do banco dela. Web e Android nativo usam a mesma API e os mesmos pedidos.

## Cobertura do D-8

Escopo oficial: [catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22). Endereços, ABIs e transações de prova: [`sepolia.json`](web/contracts/deployments/sepolia.json) e [CONTRATOS.md](docs/CONTRATOS.md).

| Nível | Item | Entregue | Prova |
|---|---|---|---|
| Fácil | Compra com Pix simulado, estados distintos, recibo, resgate com quantidade, valor e destino | ✔ | [Demo](https://lina.arnoldmoya.com) · [`verify.mjs`](web/scripts/verify.mjs) |
| Médio | Emissão de cotas em rede de teste, uma vez por pedido, com recibo verificável | ✔ | [`LinaShareV2.mintOrder`](web/contracts/LinaShareV2.sol) · [tx de emissão](https://sepolia.etherscan.io/tx/0x67ecd02fb7ca904a83a2ef5281c68707e6f173a9ff951f5c164ac60b0076e2f0) |
| Médio | Pix confirmado por webhook assinado e idempotente, Pix sem confirmação, rede indisponível com retomada do mesmo pedido, confirmação duplicada | ✔ | [`verify-pix-webhook.mjs`](web/scripts/verify-pix-webhook.mjs) · [`verify.mjs`](web/scripts/verify.mjs) · [`verify-abandon.mjs`](web/scripts/verify-abandon.mjs) · [`verify-chain.mjs`](web/scripts/verify-chain.mjs) |
| Difícil | **Conta inteligente com passkey:** endereço previsível, operação só com a assinatura da dona | ✔ | [`LinaAccount.execute`](web/contracts/LinaAccount.sol) · [`LinaAccountFactory`](web/contracts/LinaAccountFactory.sol) · [conta criada](https://sepolia.etherscan.io/tx/0x2eeedcfa774bdf5df432d9bb98fb7a08e60dd7cc90047d155d08dcbe35d7d493) · [transferência assinada](https://sepolia.etherscan.io/tx/0x872a040979562c4e7da912356417e61b53b99cd7c35fdf9bffa9753e7167d915) |
| Difícil | **Gás patrocinado:** a Lina paga a taxa de rede e registra cada custo num livro no banco; a pessoa não paga nada | ✔ | Relayer e livro `gas_sponsorship` · [livro de gás medido](docs/CONTRATOS.md#prova-na-sepolia) |
| Difícil | **Recuperação por guardiões:** janela de segurança, cancelamento pela dona, mesma conta e mesmo saldo | ✔ | [`startRecovery` / `finalizeRecovery`](web/contracts/LinaAccount.sol) · [início](https://sepolia.etherscan.io/tx/0x9dd1a5bc11ac470d634d85bccd5a80da5bec3385af482e978541cfd3a90714ec) · [finalização](https://sepolia.etherscan.io/tx/0xf688ab4692eda7232b4543b0248865834d80a7b83d3836f46b20e92fd41ef076) |
| Difícil | **Limite diário no contrato:** 5 cotas de saída por conta por dia de Brasília | ✔ | [`dailyOutflowRemaining`](web/contracts/LinaShareV2.sol) · [tx que atinge 5/5](https://sepolia.etherscan.io/tx/0xf0f20e2a6880084f53d95f69bc772a53135e49da28c2bb38d70fac8f8fd7ff27) |
| Difícil | **Ponte com custódia:** o Pix do resgate só sai depois de a Lina conferir o evento `Redeemed` no registro público; trilha de auditoria encadeada por hash | ✔ | [`LinaShareV2.redeem`](web/contracts/LinaShareV2.sol) · [resgate com NAV](https://sepolia.etherscan.io/tx/0xac935dde2650682ad435d62885ad30d3977094f9186a1dabe4b62da6a35161a0) · verificador `custody.mjs` e trilha `audit.mjs` |

## Como funciona

```mermaid
flowchart TD
    U["📱 Luiza<br/>web ou Android"] -- "assina com passkey" --> API["API Lina<br/>Next.js"]
    B["🏦 Banco Aurora<br/>Pix"] -- "webhook Pix<br/>assinado (HMAC)" --> API
    API --> DB[("Postgres · Neon<br/>pedidos, Pix,<br/>auditoria, gás")]
    API --> R["Relayer<br/>Lina paga o gás"]
    subgraph S["Ethereum Sepolia · registro público"]
        A["LinaAccount<br/>conta da Luiza"] --> T["LinaShareV2<br/>cotas · limite diário"]
    end
    R -- "emite 1× por pedido" --> T
    R -- "transferência e resgate<br/>assinados pela Luiza" --> A
    T -. "evento conferido<br/>antes do Pix do resgate" .-> API
```

- **Web:** Next.js 16 e React 19, API em `/api/demo`, Postgres Neon, `viem` para a rede. Moldura de telefone no desktop, responsiva no celular.
- **Contratos (Sepolia):** `LinaAccountFactory` cria uma `LinaAccount` por pessoa (clone EIP-1167, CREATE2), que verifica a assinatura P-256 da passkey (WebAuthn, OpenZeppelin 5.6.1). `LinaShareV2` é o ERC-20 de cotas: emissão única por pedido, só contas da Lina recebem, limite diário de saída, resgate com NAV.
- **Android:** Kotlin e Jetpack Compose, mesma API; passkey via Credential Manager. Cobre a jornada principal (Pix, Banco Aurora, registro, recibo, resgate, transferência); recuperação por pessoa de confiança, trilha de auditoria e chat da banca ficam na web.
- **Passkeys:** WebAuthn no navegador (`@simplewebauthn`) e Credential Manager no Android. A chave privada fica no aparelho; o servidor guarda só a chave pública.

Diagramas de sequência: [FLUXOS.md](docs/FLUXOS.md). Contratos, desafios assinados e provas: [CONTRATOS.md](docs/CONTRATOS.md). Decisões: [ADR 0001](docs/adr/0001-smart-account-and-redemption-saga.md).

## Onde a Lina se encaixa

A Lina é a camada de experiência que um participante regulado coloca na frente do seu cliente: uma gestora, uma assessoria ou uma fintech, atuando como prestadora de serviços de ativos virtuais (SPSAV, Resoluções BCB 519 a 521) ou como distribuidora autorizada pela CVM. O parceiro cuida da emissão e da custódia; a Lina entrega o Pix de entrada, a conta com passkey e o resgate conferível. É o mesmo papel de interoperabilidade entre participantes regulados que a Glina ocupa.

**Modelo de receita:** tarifa por operação paga pelo parceiro, com o custo de rede absorvido e medido no livro de gás.

## Validação

Cada promessa deste README tem um script. Os de jornada rodam contra a demo publicada ou um servidor local (`LINA_TEST_URL`); os de contrato, contra a Sepolia.

| Script | O que prova |
|---|---|
| [`verify.mjs`](web/scripts/verify.mjs) | Jornada completa: Pix sem confirmação não emite, confirmações concorrentes emitem uma vez, registro ocupado responde “tente de novo” e o mesmo pedido é retomado, resgate parcial e idempotente |
| [`verify-pix-webhook.mjs`](web/scripts/verify-pix-webhook.mjs) | O Pix só é confirmado pelo webhook assinado do Banco Aurora: sem assinatura, outro segredo, corpo alterado ou assinatura vencida dão 401; valor diferente dá 409; 6 entregas simultâneas do mesmo pagamento aplicam 1; webhook repetido após o registro não emite de novo |
| [`verify-abandon.mjs`](web/scripts/verify-abandon.mjs) | Conexão cortada durante “Consultando o registro” (app fechado): o pedido continua salvo e a nova consulta registra uma única vez, sem novo Pix |
| [`verify-chain.mjs`](web/scripts/verify-chain.mjs) | Na Sepolia: saldo após emissão, transferência única sob confirmação concorrente e uma única queima no resgate, com conferência da oferta total |
| [`verify-passkey.mjs`](web/scripts/verify-passkey.mjs) | Assinatura obrigatória; reuso, outra quantidade, outra operação, outra origem e outra sessão recusados |
| [`verify-contracts.mjs`](web/scripts/verify-contracts.mjs) | 29/29 verificações dos contratos na Sepolia (conta, recuperação, limite, custódia) |
| [`verify-demo-profiles.mjs`](web/scripts/verify-demo-profiles.mjs) · [`verify-demo-signer.mjs`](web/scripts/verify-demo-signer.mjs) | Perfis prontos isolados por visitante; a assinatura de demonstração não vale para outra operação nem para carteiras criadas |
| [`verify-dificil.mjs`](web/scripts/verify-dificil.mjs) | Itens do Difícil ponta a ponta pela API: conta, gás patrocinado, custódia e recuperação |
| [`measure-time.mjs`](web/scripts/measure-time.mjs) | Cronometragem do login ao recibo ([resultado](docs/entrega/TEMPO.md)) |

```powershell
cd web
npm ci
$env:LINA_TEST_URL = "https://lina.arnoldmoya.com"
npm run test:e2e
```

Setup local, variáveis e deploy: [web/README.md](web/README.md) e [GLOSSARIO.md](GLOSSARIO.md). Android: [android/README.md](android/README.md).

## Da demo à produção

A arquitetura já é a de produção; o que muda são as integrações.

| Na demo | Em produção |
|---|---|
| Pix no Banco Aurora (fictício), confirmado por webhook assinado e idempotente | Trocar o Banco Aurora por um PSP Pix real: o webhook já existe |
| Cotas fictícias com NAV publicado pelo emissor | Fundo real de Treasuries via parceiro emissor |
| Ethereum Sepolia | Rede principal ou L2 escolhida com o parceiro |
| Perfis prontos assinados por chave de demonstração; passkey do aparelho em “Criar minha carteira” | Passkey do aparelho para todos, com reentrada em outro aparelho |
| Relayer próprio paga o gás | Paymaster ERC-4337 com política por parceiro |
| Pix do resgate liberado após conferir o evento on-chain | Liquidação atômica (DvP) e auditoria externa dos contratos |

Detalhes em [LIMITATIONS.md](LIMITATIONS.md).

## Uso de IA

O time escreveu as especificações e dirigiu e revisou o código, feito com apoio de Claude (Anthropic) e modelos da OpenAI. No produto, a IA aparece em dois lugares e nunca movimenta dinheiro: a ajuda por voz escolhe respostas pré-gravadas, e o chat “Como foi feito?” responde à banca a partir de um contexto fixo. [Declaração completa](docs/entrega/USO-DE-IA.md) · [Como o vídeo foi feito](docs/entrega/VIDEO.md).

## Créditos e licença

**Imagens:** adaptações das [poses da Lina, da Glina](https://www.hacklabglina.com/#lina), disponibilizadas para projetos do Hacklab. **Licença do material original do repositório:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br). Imagens da Glina e dependências seguem seus próprios termos. Luiza, a pessoa de confiança, o Banco Aurora, saldos e cotas são fictícios; as transações na Sepolia são reais, em rede de teste.
