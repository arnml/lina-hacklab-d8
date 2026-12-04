# Glossário de variáveis da Lina

Todas as variáveis de ambiente do projeto, com o que fazem, onde são lidas e um exemplo seguro. Para o ambiente local use `web/.env.local`; na hospedagem, as variáveis do projeto Vercel. **Nunca** versione valores secretos nem use prefixo `NEXT_PUBLIC_` neles.

## Rede e contrato (Sepolia)

| Variável | Obrigatória | Padrão | Significado |
|---|---|---|---|
| `LINA_CHAIN_MODE` | Não | `simulation` | Escolhe como compra e resgate tocam a rede. `sepolia`: a compra emite cotas ERC-20 e o resgate as **queima** na Ethereum Sepolia. `simulation`: tudo fica só no Postgres, sem rede. Qualquer outro valor deixa a API em estado inválido e as operações respondem “Configuração da rede inválida”. |
| `LINA_SEPOLIA_RPC_URL` | Em `sepolia` | — | Endereço HTTP do provedor RPC da Sepolia (por exemplo, Alchemy). O servidor confere que a rede é a Sepolia (chain id 11155111) antes de enviar qualquer transação. Contém a chave do provedor: trate como segredo. |
| `LINA_ISSUER_PRIVATE_KEY` | Em `sepolia` | — | Chave privada do **emissor**, dono do contrato `LinaShare`. Assina `mintOrder` (compra) e `redeemOrder` (resgate) e paga o gás. Use uma conta só com ETH de teste. **Segredo**: nunca no Git, no cliente nem no APK. |
| `LINA_SHARE_CONTRACT_ADDRESS` | Em `sepolia` | — | Endereço do contrato `LinaShare` publicado por `npm run chain:deploy`. Ao publicar um novo contrato, atualize esta variável **e** `LINA_CONTRACT_DEPLOY_BLOCK` juntas, no `.env.local` e na hospedagem. |
| `LINA_CONTRACT_DEPLOY_BLOCK` | Em `sepolia` | — | Número do bloco em que o contrato foi publicado. É o ponto inicial da busca de eventos usada para recuperar um recibo (compra ou queima) quando a resposta da API se perde. Um bloco anterior ao deploy só deixa a busca mais lenta; um posterior pode não achar o evento. |
| `LINA_DEMO_WALLET_ADDRESS` | Não | — | **Em desuso.** Antes era a carteira única da demonstração. Hoje cada perfil de cada sessão tem o seu endereço on-chain, derivado de `sessão + perfil` (`profileWallet`), e esta variável não é mais lida. Pode ser removida. |
| `LINA_ISSUER_MIN_BALANCE_WEI` | Não | `2000000000000000` (0,002 ETH) | Reserva mínima de ETH de teste, em wei, que o emissor deve manter **além** do custo estimado de cada transação. Abaixo disso a compra ou a queima é recusada com “emissor sem ETH de teste”. |
| `LINA_RPC_LOG_BLOCK_RANGE` | Não | `100` | Quantos blocos cada busca `eth_getLogs` percorre ao recuperar um recibo. Aceita de 1 a 5000. O plano gratuito da Alchemy limita a 10 blocos: use `10` nesse caso (é o valor do `.env.example`). |

## Banco de dados e voz

| Variável | Obrigatória | Padrão | Significado |
|---|---|---|---|
| `DATABASE_URL` | Sim | — | Conexão com o Postgres dedicado da Lina (Neon). Guarda sessões, pedidos, resgates e o hash das transações. Use um banco por ambiente. |
| `DATABASE_URL_POOLED` | Não | — | Alternativa pooled, usada pela API quando `DATABASE_URL` está vazia. |
| `DATABASE_URL_UNPOOLED` | Não | — | Conexão direta, preferida por `npm run db:migrate` (migrações). Se faltar, a migração usa `DATABASE_URL`. |
| `OPENAI_API_KEY` | Não | — | Habilita as perguntas por voz: transcrição e escolha de uma resposta pré-gravada. Fica só no servidor. Sem ela, o microfone não funciona; o restante do app segue normal. **Segredo.** |

## Passkey (confirmação de compra, transferência e resgate)

| Variável | Onde | Padrão | Significado |
|---|---|---|---|
| `LINA_PASSKEY_MODE` | Servidor | `required` | `required`: compra, transferência e resgate só rodam com uma assinatura WebAuthn (digital, rosto ou PIN do aparelho) que cobre aquela operação exata. `off`: dispensa a assinatura (útil para testes sem aparelho). Qualquer outro valor é tratado como `required`. |
| `LINA_WEBAUTHN_RP_ID` | Servidor | host da requisição | Domínio (relying party) ao qual as passkeys pertencem. Só defina se o host da API não for o domínio das passkeys. |
| `LINA_ANDROID_CERT_SHA256` | Servidor | certificado do APK de demonstração | Impressão digital SHA-256 do certificado do APK aceita como origem `android:apk-key-hash:…`. Troque ao assinar o APK com outra chave e atualize `public/.well-known/assetlinks.json`. |

## Demonstração, testes e entrega

| Variável | Onde | Padrão | Significado |
|---|---|---|---|
| `LINA_RECOVERY_DELAY_SECONDS` | Servidor | `180` | Prazo de segurança, em segundos, entre a aprovação da pessoa de confiança e a conclusão da recuperação de acesso. Aceita de 1 a 86400. Só vale no modo `simulation`. Reduza para demonstrar sem espera. |
| `LINA_TEST_URL` | `npm run test:e2e` e `scripts/verify-chain.mjs` | `http://localhost:3108` | Endereço da API que os testes de ponta a ponta chamam. Aponte para outro host para testar uma demo publicada. |
| `LINA_DATABASE_URL_POOLED` | GitHub Actions (segredo) | — | Conexão do banco usada pelo workflow que roda `npm run db:migrate` a cada push em `main`. No workflow vira `DATABASE_URL`. |
| `LINA_API_URL` | Build do Android | `https://linahacklabd8.vercel.app` | Endereço da API ao qual o app Kotlin se conecta. Entra no APK como `BuildConfig.API_URL`. |

## Estados do resgate (referência rápida)

Aparecem em `lina_demo_redemptions.state` e na tela de progresso:

| Estado | Significa |
|---|---|
| `locked` | Cotas reservadas; ainda dá para cancelar. |
| `verified` | Quantidade, valor e destino conferidos; ainda dá para cancelar. |
| `burning` | Queima na Sepolia em andamento; **não** dá mais para cancelar. Se a resposta se perder, continuar retoma o mesmo pedido. |
| `pix_credited` | Cotas queimadas e Pix simulado registrado. |
| `finalized` | Resgate concluído. |

### Estados da transferência

| Estado | Significa |
|---|---|
| `pending` | Reserva o saldo e o limite de quem envia; a transação on-chain ainda não foi confirmada. Repetir o mesmo pedido retoma a mesma transferência. |
| `completed` | Transação confirmada; a pessoa de destino passa a ver as cotas. |
| `cancelled` | Recusada de forma definitiva (sem cotas ou sem limite on-chain); as cotas continuam com quem enviou. |
| `cancelled` / `failed` | Cotas devolvidas à carteira. `failed` também ocorre quando a carteira on-chain do perfil não tem cotas ou limite para queimar. |
