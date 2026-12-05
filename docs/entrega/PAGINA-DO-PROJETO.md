# Página do projeto · textos para a plataforma

Textos prontos para colar nos campos da [Área de Times](https://www.hacklabglina.com/times). Antes de enviar, confira o selo “Projeto enviado”.

## (i) Nome do projeto

```
Lina
```

## (ii) Resumo

```
Lina torna investir no Tesouro americano tão fácil quanto mandar um Pix. A Luiza, 55 anos, paga com Pix no app do banco e em cerca de 15 segundos tem cotas registradas num registro público, com recibo verificável. Sem senha, sem 12 palavras e sem taxa de rede: o celular assina cada operação com digital ou rosto, a Lina paga o gás e o contrato limita saídas e permite recuperar a conta com uma pessoa de confiança. Pix sem confirmação, queda de rede e confirmação duplicada não geram compra repetida. Demo no navegador, sem cadastro.
```

<!-- 534 caracteres -->

## (iii) Vídeo do pitch

```
https://drive.google.com/drive/folders/1K3ZwmGbkmJFrf1KxaMcgcyK8CAI9qv2T?usp=sharing
```

## (iv) Repositório

```
https://github.com/arnml/lina-hacklab-d8
```

## (v) Demo

```
https://lina.arnoldmoya.com
```

## (vi) Detalhes do projeto

### O que a solução faz

A Lina é uma carteira de investimento para quem usa Pix e nunca usou cripto. A pessoa escolhe cotas fictícias do Tesouro dos EUA, paga com Pix simulado num banco fictício (Banco Aurora), que confirma o pagamento por webhook assinado e idempotente, e recebe as cotas numa conta inteligente na Ethereum Sepolia, protegida por passkey. Os estados são explícitos (Pix aguardando, Pix recebido, cotas registradas) e o saldo só sobe depois do registro. No resgate, a pessoa confere quantidade, valor estimado e destino antes de autorizar; o Pix de volta só é liberado depois de a Lina conferir o evento de resgate no registro público. A demo inclui transferência para uma pessoa de confiança, limite diário de 5 cotas imposto pelo contrato, recuperação da conta por guardião com janela de segurança e ajuda por voz opcional. Web e Android nativo usam a mesma API.

### Como testar

1. Abra https://lina.arnoldmoya.com e toque em **Entrar como Luiza** (sem cadastro).
2. Toque em **Investir**, escolha a quantidade e toque em **Gerar Pix**.
3. Toque em **Pagar no app do banco** e, no Banco Aurora (fictício), em **Pagar**.
4. De volta à Lina, veja “Pix recebido” com saldo ainda zero e toque em **Consultar registro**.
5. No recibo, toque em **Conferir registro** para ver a transação no Etherscan.
6. Em **Ver minhas cotas → Resgatar cotas**, confira quantidade, valor e destino e confirme.
7. Siga as etapas do resgate até o Pix chegar no Banco Aurora.
8. Volte ao início e toque em **Entrar como pessoa de confiança** para ver a transferência e a recuperação.

Android: https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk

### Tecnologias

- **Web:** Next.js 16, React 19, motion, Postgres (Neon), viem.
- **Contratos (Ethereum Sepolia):** Solidity 0.8 com OpenZeppelin Contracts 5.6.1. `LinaAccountFactory` e `LinaAccount` (conta inteligente que verifica a passkey P-256 / WebAuthn), `LinaShareV2` (ERC-20 de cotas fictícias com emissão única por pedido, limite diário e resgate com NAV).
- **Passkeys:** WebAuthn com `@simplewebauthn` na web; Credential Manager no Android.
- **Android:** Kotlin e Jetpack Compose.
- **Voz:** OpenAI (transcrição, embeddings e classificação) escolhendo áudios pré-gravados.
- **Chat da banca “Como foi feito?”:** OpenAI `gpt-4o-mini` com contexto fixo do projeto, só no desktop.

### Testes realizados

- **14,5 s de mediana** do login ao recibo na demo publicada (3 execuções, 4/12/2026).
- `verify.mjs`: Pix sem confirmação não emite; confirmações concorrentes emitem uma vez; o mesmo pedido é retomado; resgate parcial e idempotente.
- `verify-pix-webhook.mjs`: Pix confirmado só por webhook assinado (HMAC); assinatura ausente, errada, vencida ou corpo alterado recusados; valor diferente recusado; 6 entregas simultâneas do mesmo pagamento aplicam 1.
- `verify-abandon.mjs`: conexão cortada durante o registro; a nova consulta registra uma única vez, sem novo Pix.
- `verify-chain.mjs`: transferência única com confirmação duplicada e queima no resgate, na Sepolia.
- `verify-passkey.mjs`: assinatura obrigatória; reuso, outra quantidade, operação, origem ou sessão recusados.
- `verify-contracts.mjs`: 29/29 verificações dos contratos na Sepolia (replay, chave errada, dados alterados, emissor sem poder sobre cotas alheias, limite diário, recuperação com prazo e cancelamento).
- `verify-demo-profiles.mjs` e `verify-demo-signer.mjs`: perfis prontos isolados por visitante.

Scripts e provas: https://github.com/arnml/lina-hacklab-d8/tree/main/web/scripts

### Limitações (hoje na demo → próximo passo)

- Pix simulado no Banco Aurora, confirmado por webhook assinado → PSP Pix real no mesmo webhook.
- Cotas fictícias com NAV do emissor → fundo real via parceiro regulado.
- Ethereum Sepolia → rede principal ou L2 definida com o parceiro.
- Perfis prontos assinados por chave de demonstração no servidor; passkey real em “Criar minha carteira” → passkey real para todos.
- Relayer próprio paga o gás → paymaster ERC-4337.
- Pix do resgate liberado após conferir o evento on-chain → liquidação atômica (DvP).
- Contratos testados, sem auditoria externa → auditoria independente.

### Dados fictícios

Luiza Moya, a pessoa de confiança, o Banco Aurora, saldos bancários, códigos Pix, preços (R$ 50 por cota na compra, NAV de resgate) e as cotas são fictícios. Nenhum dinheiro real é movimentado. As transações na Sepolia são reais, numa rede de teste, sem valor financeiro.

### Componentes de terceiros

| Componente | Uso | Licença |
|---|---|---|
| Next.js 16.4.6 | Framework web | MIT |
| React / React DOM 19.2.3 | Interface | MIT |
| viem 2.58.8 | Cliente Ethereum | MIT |
| @simplewebauthn/browser 14.0.0 e /server 14.1.0 | Passkeys (WebAuthn) | MIT |
| OpenZeppelin Contracts 5.6.1 | ERC-20, WebAuthn/P-256, clones | MIT |
| motion 15.0.0 | Animações | MIT |
| qrcode 1.5.4 | QR do Pix | MIT |
| @neondatabase/serverless 1.2.2 | Driver Postgres | MIT |
| @neon/config 1.14.13 e @neon/env 2.1.16 | Configuração Neon | Apache-2.0 |
| solc-js 0.8.39 (só para compilar) | Compilador Solidity | MIT (wrapper); compilador GPL-3.0 |
| AndroidX / Jetpack Compose | App Android | Apache-2.0 |
| AndroidX Credentials 1.5.0 (Credential Manager) | Passkeys no Android | Apache-2.0 |
| AndroidX Biometric 1.1.0 | Desbloqueio local | Apache-2.0 |
| ZXing core 3.5.3 | QR no Android | Apache-2.0 |
| Fonte Roboto | Tipografia | SIL OFL 1.1 ([texto](https://github.com/arnml/lina-hacklab-d8/blob/main/web/public/roboto-OFL.txt)) |
| Personagem Lina | Imagens | © Glina, uso permitido em projetos do Hacklab |
| OpenAI API | Voz opcional e chat da banca | Termos de uso da OpenAI |

O material original do repositório é licenciado sob CC BY 4.0.

## (vii) Declaração de uso de IA

```
As especificações do produto foram escritas pelo time, sem IA. O código, os testes e a documentação foram escritos com apoio de Claude (Anthropic; modelos Claude Opus 5.5 e Claude Sonnet 5.5) e de modelos da OpenAI (Sol 6 e Sol 6.1), sob direção e revisão do time. Dentro do produto, a ajuda por voz opcional usa a OpenAI para transcrever a pergunta e escolher uma resposta pré-gravada de um catálogo fechado (embeddings e classificação); a IA não gera fala livre nem movimenta dinheiro. O chat “Como foi feito?”, só no desktop, responde perguntas da banca com gpt-4o-mini a partir de um contexto fixo do projeto, sem acesso à carteira e sem executar ações. Os áudios foram gerados com ElevenLabs (Eleven v4, voz GDzHdQOi6jjf8zaXhCYD). O vídeo do pitch foi produzido com Remotion, com código feito com apoio de IA, e narração gerada com ElevenLabs a partir da voz clonada do próprio fundador. As fotos da personagem fictícia Luiza foram geradas com a OpenAI Images API e trazem a legenda "Imagem gerada por IA"; a trilha usa efeitos do ElevenLabs Sound Effects. O uso das ferramentas respeitou os termos de cada fornecedor. Declaração completa: https://github.com/arnml/lina-hacklab-d8/blob/main/docs/entrega/USO-DE-IA.md
```
