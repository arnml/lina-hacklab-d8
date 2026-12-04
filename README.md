# Lina

**Investir no Tesouro americano tão fácil quanto mandar um Pix.**

Projeto do desafio D-8 “Do Pix à cota em 60 segundos” · Hacklab Glina 2026.

[![Build web](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/web-build.yml)
[![Build Android](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml/badge.svg?branch=main)](https://github.com/arnml/lina-hacklab-d8/actions/workflows/android-apk.yml)
[![Licença CC BY 4.0](https://img.shields.io/badge/licen%C3%A7a-CC%20BY%204.0-174d42)](#créditos-e-licença)

### [▶ Abrir demo](https://linahacklabd8.vercel.app) · [Ver vídeo](VIDEO_URL) · [Prova no registro público](https://sepolia.etherscan.io/address/0xe28ee22489acf9c1df8f9a6f95e45c57803828a6)

![Recibo da compra na Lina, dentro da moldura de telefone da demo web](docs/img/recibo.png)

Sem cadastro e sem instalar nada: abra no navegador e toque em **Entrar como Luiza**. No Android, baixe o [APK](https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk).

## Avalie em 2 minutos

1. Abra a [demo](https://linahacklabd8.vercel.app) e toque em **Entrar como Luiza**. A carteira abre pronta, com o limite diário visível.
2. Toque em **Investir**, escolha a quantidade e veja o total em reais, o câmbio e “Taxa de rede: paga pela Lina”. Toque em **Gerar Pix**.
3. Toque em **Pagar no app do banco**. Abre o **Banco Aurora**, um banco fictício: confira valor, destinatário e pedido e toque em **Pagar**.
4. De volta à Lina, o pedido mostra **Pix recebido**, mas o saldo ainda não mudou. Toque em **Consultar registro**.
5. O **recibo** aparece com as três etapas concluídas (Pix aguardando → Pix recebido → cotas registradas) e o link **Conferir registro**, que abre a transação no Etherscan.
6. Em **Ver minhas cotas**, toque em **Resgatar cotas**. Antes de autorizar, a tela mostra quantidade, valor estimado, destino do Pix e o limite que sobra.
7. Toque em **Confirmar resgate**. A folha de confirmação repete o **resumo da operação** que está sendo assinada.
8. Siga as etapas do resgate: pedido conferido → baixa das cotas no registro público → **o Pix chega no Banco Aurora**.
9. Na carteira, **Transferir cotas para Pessoa de confiança** mostra o mesmo cuidado: quantidade, destino e limite antes de assinar. 
10. **Recuperação por guardião:** na carteira da Luiza, toque em **Perdi meu celular**. A pessoa de confiança vê um resumo em português e aprova; começa uma janela de segurança de 1 minuto em que a Luiza ainda pode tocar em **Não fui eu — cancelar**. Depois, **Ativar aparelho novo** devolve a mesma conta, com o mesmo saldo, protegida pela nova chave.
11. Em **Atividade**, veja a trilha de auditoria encadeada (“Histórico íntegro”) e, no recibo do resgate, a conferência do registro público antes de o Pix ser liberado.

**O que observar:** o saldo só sobe depois do registro; recarregar ou fechar a página no meio retoma o mesmo pedido, sem novo Pix; cada recibo e comprovante tem link verificável; o banco mostra o dinheiro saindo e chegando.

| Boas-vindas | Pix no Banco Aurora | Recibo |
|---|---|---|
| ![Tela de boas-vindas](docs/img/boas-vindas.png) | ![Pix no Banco Aurora, banco fictício](docs/img/banco-aurora-pix.png) | ![Recibo da compra](docs/img/recibo.png) |

## O problema

Luiza tem 55 anos, faz Pix todos os dias e nunca comprou cripto. Quando um app pede doze palavras secretas, “gás” e um endereço `0x…`, ela desiste, e com razão.

- **O Pix já é o hábito:** 154 milhões de pessoas físicas usam Pix (89% dos adultos), e o uso entre quem tem mais de 60 anos chegou a 51% ([BCB via Agência Gov, nov/2026](https://agenciagov.ebc.com.br/noticias/202611/pix-celebra-6-anos-como-motor-de-inclusao-e-eficiencia-financeira-em-todo-o-brasil)).
- **O ativo já existe:** títulos do Tesouro dos EUA tokenizados somam cerca de US$ 15 bilhões no mundo ([rwa.xyz, 2026](https://app.rwa.xyz/treasuries)).
- **O Brasil já adota:** 5º lugar no índice global de adoção de cripto ([Chainalysis, 2025](https://www.chainalysis.com/blog/2025-global-crypto-adoption-index/)).

Não encontramos uma plataforma brasileira que ofereça Tesouro americano tokenizado diretamente ao investidor de varejo. A Lina liga as duas pontas: começa no Pix e termina numa cota registrada, sem que a pessoa precise aprender blockchain.

## 60 segundos em números

| | |
|---|---|
| **14,5 s** | mediana do login ao recibo, medida na demo pública ([TEMPO.md](docs/entrega/TEMPO.md)) |
| **4** | casos de falha provados por script: Pix sem confirmação, conexão perdida com retomada do mesmo pedido, confirmação duplicada, resgate repetido |
| **0** | emissões duplicadas: o contrato emite uma vez por pedido |
| **1** | assinatura de passkey por operação, sem senha e sem frase secreta |
| **5 cotas/dia** | limite de saída imposto pelo próprio contrato |

## O que torna a Lina diferente

- **Você assina o que lê.** Antes da digital, a Lina mostra um resumo em português (operação, quantidade, valor, destino). A assinatura vale só para aquela operação: a conta inteligente recusa qualquer dado alterado depois da assinatura.
- **Lina fala.** Ajuda por voz opcional: a IA só escolhe uma resposta **pré-gravada** de um catálogo fechado e nunca movimenta dinheiro. Enquanto a Lina diz “toque em Investir”, o botão brilha. [Como funciona](docs/VOZ.md).
- **Você não precisa pagar de novo.** Estados explícitos (Pix aguardando, Pix recebido, cotas registradas) e pedidos que podem ser retomados após queda de rede, recarga ou app fechado.
- **Proteção no próprio contrato.** Limite diário de saída e recuperação por pessoa de confiança com janela de segurança vivem no código on-chain, não só no servidor.
- **Banco Aurora.** A pessoa vê o Pix sair e chegar como num app de banco de verdade (marcado como fictício). Web e Android nativo usam a mesma API.

## Cobertura do D-8

Escopo oficial: [catálogo D-8, pp. 22–24](https://www.hacklabglina.com/assets/docs/desafios-v3.pdf#page=22). Endereços, ABIs e transações de prova: [`sepolia.json`](web/contracts/deployments/sepolia.json) e [CONTRATOS.md](docs/CONTRATOS.md).

| Nível | Item | Entregue | Prova |
|---|---|---|---|
| Fácil | Compra com Pix simulado, estados distintos, recibo, resgate com quantidade, valor e destino | ✔ | [Demo](https://linahacklabd8.vercel.app) · [`verify.mjs`](web/scripts/verify.mjs) |
| Médio | Emissão de cotas em rede de teste, uma vez por pedido, com recibo verificável | ✔ | [`LinaShareV2.mintOrder`](web/contracts/LinaShareV2.sol) · [tx de emissão](https://sepolia.etherscan.io/tx/0x67ecd02fb7ca904a83a2ef5281c68707e6f173a9ff951f5c164ac60b0076e2f0) |
| Médio | Pix sem confirmação, rede indisponível com retomada do mesmo pedido, confirmação duplicada | ✔ | [`verify.mjs`](web/scripts/verify.mjs) · [`verify-abandon.mjs`](web/scripts/verify-abandon.mjs) · [`verify-chain.mjs`](web/scripts/verify-chain.mjs) |
| Difícil | **Conta inteligente com passkey:** endereço previsível, operação só com a assinatura da dona | ✔ | [`LinaAccount.execute`](web/contracts/LinaAccount.sol) · [`LinaAccountFactory`](web/contracts/LinaAccountFactory.sol) · [conta criada](https://sepolia.etherscan.io/tx/0x2eeedcfa774bdf5df432d9bb98fb7a08e60dd7cc90047d155d08dcbe35d7d493) · [transferência assinada](https://sepolia.etherscan.io/tx/0x872a040979562c4e7da912356417e61b53b99cd7c35fdf9bffa9753e7167d915) |
| Difícil | **Gás patrocinado:** a Lina paga a taxa de rede e registra cada custo num livro no banco; a pessoa não paga nada | ✔ | Relayer e livro `gas_sponsorship` · [livro de gás medido](docs/CONTRATOS.md#prova-na-sepolia) |
| Difícil | **Recuperação por guardiões:** janela de segurança, cancelamento pela dona, mesma conta e mesmo saldo | ✔ | [`startRecovery` / `finalizeRecovery`](web/contracts/LinaAccount.sol) · [início](https://sepolia.etherscan.io/tx/0x9dd1a5bc11ac470d634d85bccd5a80da5bec3385af482e978541cfd3a90714ec) · [finalização](https://sepolia.etherscan.io/tx/0xf688ab4692eda7232b4543b0248865834d80a7b83d3836f46b20e92fd41ef076) |
| Difícil | **Limite diário no contrato:** 5 cotas de saída por conta por dia de Brasília | ✔ | [`dailyOutflowRemaining`](web/contracts/LinaShareV2.sol) · [tx que atinge 5/5](https://sepolia.etherscan.io/tx/0xf0f20e2a6880084f53d95f69bc772a53135e49da28c2bb38d70fac8f8fd7ff27) |
| Difícil | **Ponte com custódia:** o Pix do resgate só sai depois de a Lina conferir o evento `Redeemed` no registro público; trilha de auditoria encadeada por hash | ✔ | [`LinaShareV2.redeem`](web/contracts/LinaShareV2.sol) · [resgate com NAV](https://sepolia.etherscan.io/tx/0xac935dde2650682ad435d62885ad30d3977094f9186a1dabe4b62da6a35161a0) · verificador `custody.mjs` e trilha `audit.mjs` |
| Próximo passo | Liquidação atômica (entrega contra pagamento, DvP) | — | Ver [Hoje na demo → Próximo passo](#hoje-na-demo--próximo-passo) |

`verify-contracts.mjs` passou **29/29** verificações na Sepolia, incluindo replay, chave errada, dados alterados, emissor tentando mover cotas alheias e recuperação antes do prazo, todas recusadas.

## Como funciona

```
Celular (web ou Android) ──passkey──▶ API Lina (Next.js) ──▶ Postgres (Neon): pedidos, Pix, auditoria, gás
                                          │
                                          └─ relayer (paga o gás) ──▶ Sepolia: LinaAccount ─▶ LinaShareV2
```

- **Web:** Next.js 16 e React 19, API em `/api/demo`, Postgres Neon, `viem` para a rede. Moldura de telefone no desktop, responsiva no celular.
- **Contratos (Sepolia):** `LinaAccountFactory` cria uma `LinaAccount` por pessoa (clone EIP-1167, CREATE2), que verifica a assinatura P-256 da passkey (WebAuthn, OpenZeppelin 5.6.1). `LinaShareV2` é o ERC-20 de cotas fictícias: emissão única por pedido, só contas da Lina recebem, limite diário de saída, resgate com NAV.
- **Android:** Kotlin e Jetpack Compose, mesma API; passkey via Credential Manager.
- **Passkeys:** WebAuthn no navegador (`@simplewebauthn`) e Credential Manager no Android. O servidor guarda só a chave pública.

Diagramas de sequência: [FLUXOS.md](docs/FLUXOS.md). Contratos, desafios assinados e provas: [CONTRATOS.md](docs/CONTRATOS.md). Decisões: [ADR 0001](docs/adr/0001-smart-account-and-redemption-saga.md).

## Onde a Lina se encaixa

A Lina é a camada de experiência que um participante regulado coloca na frente do seu cliente: uma gestora, uma assessoria ou uma fintech, atuando como prestadora de serviços de ativos virtuais (SPSAV, Resoluções BCB 519 a 521) ou como distribuidora autorizada pela CVM. O parceiro cuida da emissão e da custódia; a Lina entrega o Pix de entrada, a conta com passkey e o resgate conferível. É o mesmo papel de interoperabilidade entre participantes regulados que a Glina ocupa. Hipótese de receita: tarifa por operação paga pelo parceiro, com o custo de rede absorvido e medido no livro de gás.

## Hoje na demo → Próximo passo

| Hoje na demo | Próximo passo |
|---|---|
| Pix simulado no Banco Aurora, com estados e retomada reais | Integrar um PSP Pix com webhook de confirmação |
| Cotas fictícias, NAV publicado pelo emissor | Cotas de um fundo real de Treasuries via parceiro emissor |
| Registro na Sepolia (rede de teste) | Rede principal ou L2 escolhida com o parceiro |
| Perfis prontos assinados por uma chave de demonstração no servidor; passkey real em “Criar minha carteira” | Passkey real para todos, com reentrada em outro aparelho |
| Relayer próprio paga o gás | Paymaster ERC-4337 e política de patrocínio por parceiro |
| Resgate em etapas com conferência do evento antes do Pix | Liquidação atômica (DvP) e auditoria externa dos contratos |

Detalhes em [LIMITATIONS.md](LIMITATIONS.md).

## Validação

Todos os scripts ficam em [`web/scripts`](web/scripts) e rodam contra a demo publicada ou um servidor local (`LINA_TEST_URL`).

| Script | O que prova |
|---|---|
| [`verify.mjs`](web/scripts/verify.mjs) | Jornada completa: Pix sem confirmação não emite, confirmações concorrentes emitem uma vez, registro ocupado responde “tente de novo” e o mesmo pedido é retomado, resgate parcial e idempotente |
| [`verify-abandon.mjs`](web/scripts/verify-abandon.mjs) | Conexão cortada durante “Consultando o registro” (app fechado): o pedido continua salvo e a nova consulta registra uma única vez, sem novo Pix |
| [`verify-chain.mjs`](web/scripts/verify-chain.mjs) | Na Sepolia: transferência única com confirmação duplicada e queima no resgate, com supply conferido |
| [`verify-passkey.mjs`](web/scripts/verify-passkey.mjs) | Assinatura obrigatória; reuso, outra quantidade, outra operação, outra origem e outra sessão recusados |
| [`verify-contracts.mjs`](web/scripts/verify-contracts.mjs) | 29 verificações dos contratos na Sepolia (conta, recuperação, limite, custódia) |
| [`verify-demo-profiles.mjs`](web/scripts/verify-demo-profiles.mjs) · [`verify-demo-signer.mjs`](web/scripts/verify-demo-signer.mjs) | Perfis prontos isolados por visitante; assinatura de demonstração não vale para outra operação nem para carteiras criadas |
| [`verify-dificil.mjs`](web/scripts/verify-dificil.mjs) | Itens do Difícil ponta a ponta pela API: conta, gás patrocinado, custódia e recuperação |
| [`measure-time.mjs`](web/scripts/measure-time.mjs) | Cronometragem do login ao recibo ([resultado](docs/entrega/TEMPO.md)) |

```powershell
cd web
npm ci
$env:LINA_TEST_URL = "https://linahacklabd8.vercel.app"
npm run test:e2e
```

Setup local, variáveis e deploy: [web/README.md](web/README.md) e [GLOSSARIO.md](GLOSSARIO.md). Android: [android/README.md](android/README.md).

## Uso de IA

O time escreveu as especificações e dirigiu e revisou o código, feito com apoio de Claude (Anthropic) e modelos da OpenAI. Dentro do produto, a IA só escolhe respostas de voz pré-gravadas. [Declaração completa](docs/entrega/USO-DE-IA.md) · [Como o vídeo foi feito](docs/entrega/VIDEO.md).

## Créditos e licença

**Imagens:** adaptações das [poses da Lina, da Glina](https://www.hacklabglina.com/#lina), disponibilizadas para projetos do Hacklab. **Licença do material original do repositório:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br). Imagens da Glina e dependências seguem seus próprios termos.
