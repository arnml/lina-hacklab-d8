# Contratos v2 · conta com passkey, recuperação e cotas

Contratos do nível Difícil na Ethereum Sepolia. Endereços, blocos, ABIs e transações de prova ficam em [`web/contracts/deployments/sepolia.json`](../web/contracts/deployments/sepolia.json). Com `LINA_CHAIN_MODE=sepolia` o app usa v2 por padrão (`LINA_CHAIN_VERSION=v1` volta ao contrato antigo); veja "Integração no app" no fim.

## Arquitetura

| Contrato | Papel |
|---|---|
| `LinaAccount` (`web/contracts/LinaAccount.sol`) | Conta inteligente de uma pessoa. Guarda a chave pública P-256 da passkey da dona (`ownerQx`, `ownerQy`), a do guardião (`guardianQx`, `guardianQy`), o `nonce` e o prazo de recuperação. Verifica asserções WebAuthn com `WebAuthn.sol`/`P256.sol` do OpenZeppelin 5.6.1 (pré-compilado P-256 quando existir, Solidity como alternativa). |
| `LinaAccountFactory` | Cria cada conta como clone EIP-1167 com CREATE2 e é o registro de "cotista elegível" (`isAccount`). Só o emissor cria contas (onboarding). `createAccount` é idempotente. |
| `LinaShareV2` | ERC-20 "LINA2" de cotas fictícias. O emissor só emite (uma vez por `orderId`, até 100 cotas por pedido, sem teto global) e publica o NAV. Transferência e resgate só como `msg.sender`, ou seja, pela própria conta via `execute`. `approve`/`transferFrom` estão desativados. Só contas da fábrica recebem cotas. Limite de 5 cotas de saída por conta por dia de Brasília (UTC−3), somando transferências e resgates. |

**Gás patrocinado.** Qualquer endereço pode chamar `execute`, `startRecovery`, `cancelRecovery` e `finalizeRecovery`; a API usa a chave do emissor como relayer e paga o gás. Sem a asserção da passkey certa, a chamada reverte. O servidor não tem caminho para mover ou queimar cotas de alguém: as funções do token que mudam estado são `mintOrder`, `setNav`, `transferOrder`, `transfer`, `redeem` e as de `Ownable`; as de pessoa agem só sobre o saldo de `msg.sender`.

**Endereço antes do deploy.** `predictAddress(userSalt, qx, qy, gx, gy, delay)` na fábrica. O salt CREATE2 é `keccak256(abi.encode(userSalt, qx, qy, gx, gy, delay))`, então um endereço previsto só pode existir com aquelas chaves e aquele prazo. Pode-se emitir para o endereço só depois de `createAccount` (elegibilidade).

## Desafios (challenges) assinados

Todos são `bytes32`. A passkey assina o desafio como bytes brutos: o campo `challenge` do `clientDataJSON` precisa ser **base64url sem padding dos 32 bytes** (não o hex). `nonce` é lido de `LinaAccount.nonce()` no momento de montar o desafio; é único por conta e é consumido por `execute`, `startRecovery`, `cancelRecovery` e `finalizeRecovery`. Por isso, monte o desafio imediatamente antes de pedir a assinatura e não prepare duas operações em paralelo para a mesma conta. As funções `executeChallenge`, `recoverChallenge` e `cancelChallenge` da própria conta devolvem o valor esperado (útil para conferir no servidor).

```
EXECUTE_TYPEHASH = keccak256("LinaAccount.execute")
RECOVER_TYPEHASH = keccak256("LinaAccount.recover")
CANCEL_TYPEHASH  = keccak256("LinaAccount.cancelRecovery")

execute  = keccak256(abi.encode(EXECUTE_TYPEHASH, chainId, account, nonce, target, keccak256(data)))
           tipos: (bytes32, uint256, address, uint256, address, bytes32) — assina a dona
recover  = keccak256(abi.encode(RECOVER_TYPEHASH, chainId, account, nonce, newQx, newQy))
           tipos: (bytes32, uint256, address, uint256, bytes32, bytes32) — assina o guardião
cancel   = keccak256(abi.encode(CANCEL_TYPEHASH, chainId, account, nonce, pendingQx, pendingQy))
           tipos: (bytes32, uint256, address, uint256, bytes32, bytes32) — assina a dona
```

`chainId` = 11155111 (Sepolia). Para cotas, `target` = endereço do `LinaShareV2` e `data` = calldata de `transferOrder(bytes32 transferId, address to, uint256 amount)` ou `redeem(bytes32 redemptionId, uint256 amount)`. Quantidades têm 18 casas (1 cota = `1e18`). A implementação de referência em JavaScript está em [`web/scripts/lina-contracts.mjs`](../web/scripts/lina-contracts.mjs) (`executeChallenge`, `recoverChallenge`, `cancelChallenge`, `challengeToBase64url`).

O contrato exige UP e **UV** (`userVerification: "required"`) e tipo `webauthn.get`. Ele não confere `origin` nem `rpIdHash`: o vínculo da credencial ao domínio/app é garantido pelo navegador e pelo Credential Manager.

## Da asserção WebAuthn para `WebAuthnAuth`

```solidity
struct WebAuthnAuth { bytes32 r; bytes32 s; uint256 challengeIndex; uint256 typeIndex; bytes authenticatorData; string clientDataJSON; }
```

1. **Opções.** No servidor, `generateAuthenticationOptions({ challenge: <32 bytes como Uint8Array>, userVerification: "required", allowCredentials })`. O `@simplewebauthn/server` codifica o challenge em base64url. No Android, passe o mesmo base64url no JSON de `GetPublicKeyCredentialOption`.
2. **Resposta.** O navegador (`startAuthentication`) e o Credential Manager devolvem `response.clientDataJSON`, `response.authenticatorData` e `response.signature` em base64url.
3. **Conversão** (`toWebAuthnAuth` em `lina-contracts.mjs`):
   - `clientDataJSON`: decodificar base64url para a string UTF-8 exata (não reserializar).
   - `challengeIndex` = posição de `"challenge":"` na string; `typeIndex` = posição de `"type":"webauthn.get"`.
   - `authenticatorData`: bytes decodificados, em hex.
   - `signature` vem em DER: extrair `r` e `s` como `bytes32`. **Normalizar `s` para low-s**: se `s > n/2`, usar `n − s` (n da P-256). O `P256.sol` recusa `s` alto.
4. **Chave pública.** `verifyRegistrationResponse` guarda `credential.publicKey` em COSE (EC2, alg −7): `qx` = rótulo −2, `qy` = rótulo −3, 32 bytes cada (`coseToQxQy`). No Android, `getPublicKey()` (SPKI DER) termina em `04‖x‖y` (`uncompressedToQxQy`).
5. **Envio.** O servidor chama `LinaAccount.execute(target, data, auth)` (ou `startRecovery`/`cancelRecovery`) pagando o gás. Simule antes com `eth_call` para obter o erro (`InvalidSignature`, `DailyOutflowLimitExceeded`, `NotEligible`, `AlreadyRedeemed`…) sem gastar gás. Erros do token chegam borbulhados por `execute`.

## Recuperação por guardião

1. Guardião assina `recover` com a nova chave da dona → `startRecovery(newQx, newQy, auth)`; vale `readyAt = block.timestamp + recoveryDelay`.
2. Durante o prazo, a dona (chave atual) pode assinar `cancel` → `cancelRecovery(auth)`. Ela também continua podendo usar `execute`.
3. Depois de `readyAt`, qualquer um chama `finalizeRecovery()`: mesmo endereço, mesmo saldo, chave nova; o `nonce` avança e invalida asserções preparadas para a chave antiga.

O prazo é fixado por conta na criação (máximo 30 dias). Demo: 60 s (padrão do app); testes: 30 s. Só uma recuperação pendente por vez. A dona pode trocar o guardião com `execute(account, setGuardian(gx, gy))`.

## Eventos

| Contrato | Evento |
|---|---|
| `LinaAccountFactory` | `AccountCreated(account, userSalt, ownerQx, ownerQy, guardianQx, guardianQy, recoveryDelay)` |
| `LinaAccount` | `Initialized(...)`, `Executed(nonce, target, dataHash, result)`, `RecoveryStarted(nonce, newQx, newQy, readyAt)`, `RecoveryCancelled(nonce, newQx, newQy)`, `RecoveryFinalized(oldQx, oldQy, newQx, newQy)`, `GuardianChanged(gx, gy)` |
| `LinaShareV2` | `OrderIssued(orderId, account, amount)`, `OrderTransferred(transferId, from, to, amount)`, `Redeemed(account, redemptionId, amount, navE6, timestamp)`, `NavUpdated(navE6, timestamp)`, `Transfer` (ERC-20) |

`navE6` é o valor de resgate por cota em reais com 6 casas (`48500000` = R$ 48,50). `redemptions(redemptionId)` devolve `(account, amount, navE6, timestamp)` para o verificador da saga. `transferOrder` e `redeem` são idempotentes por ID: repetir reverte (`OrderAlreadyTransferred`, `AlreadyRedeemed`) e nada é movido ou queimado duas vezes.

## Prova na Sepolia

Deploy em 4 de dezembro de 2026 pelo emissor `0xFB62196f567038810E967b07e10D99b2A9E212d4`:

| Contrato | Endereço | Bloco |
|---|---|---|
| `LinaAccountFactory` | [`0x5b551c34b26eb8ec4d10b45e14ee4353ee970c6c`](https://sepolia.etherscan.io/address/0x5b551c34b26eb8ec4d10b45e14ee4353ee970c6c) | 12270767 |
| `LinaAccount` (implementação) | [`0x6955429A728fd196dfb51D4795D9563506Ad1Be0`](https://sepolia.etherscan.io/address/0x6955429A728fd196dfb51D4795D9563506Ad1Be0) | 12270767 |
| `LinaShareV2` | [`0xe28ee22489acf9c1df8f9a6f95e45c57803828a6`](https://sepolia.etherscan.io/address/0xe28ee22489acf9c1df8f9a6f95e45c57803828a6) | 12270768 |

`web/scripts/verify-contracts.mjs` passou 29/29 verificações com passkeys de software (P-256 WebAuthn), conta A `0x27F9950cbE232204581421C35Dfc71Ad9a35F5Ab` e conta B `0xa00D2772C8c4555F05e620fFA6AdaF830CD932f3` (prazo de recuperação de 30 s). As recusas foram provadas com `eth_call` (sem gastar gás), com o erro decodificado; o resultado completo e o livro de gás estão em `sepolia.json` → `verification`.

| Item do Difícil | Função / evento | Prova |
|---|---|---|
| Conta inteligente com passkey, endereço previsível | `LinaAccountFactory.predictAddress` + `createAccount` → `AccountCreated` | [tx](https://sepolia.etherscan.io/tx/0x2eeedcfa774bdf5df432d9bb98fb7a08e60dd7cc90047d155d08dcbe35d7d493) |
| Emissão idempotente por pedido para a conta | `LinaShareV2.mintOrder` → `OrderIssued`; repetir → `OrderAlreadyIssued` | [tx](https://sepolia.etherscan.io/tx/0x67ecd02fb7ca904a83a2ef5281c68707e6f173a9ff951f5c164ac60b0076e2f0) |
| Operação autorizada pela passkey, gás patrocinado | `LinaAccount.execute` → `Executed`, `OrderTransferred` | [tx](https://sepolia.etherscan.io/tx/0x872a040979562c4e7da912356417e61b53b99cd7c35fdf9bffa9753e7167d915) |
| Replay, outra chave, dados ou alvo alterados recusados | `execute` → `InvalidSignature` | `eth_call` |
| Emissor não move cotas da pessoa | `transferFrom` → `AllowancesDisabled`; `transfer`/`redeem` só sobre `msg.sender`; `execute` sem passkey → `InvalidSignature` | `eth_call` |
| Só cotista elegível recebe | `_update` → `NotEligible` (emissão e transferência para EOA) | `eth_call` |
| NAV publicado | `setNav` → `NavUpdated` | [tx](https://sepolia.etherscan.io/tx/0xed94e2f75684be885604f07901492c129bd962aaee7a083c725cc0cdcae90812) |
| Resgate com NAV, idempotente | `redeem` → `Redeemed(account, redemptionId, amount, navE6, timestamp)`; repetir → `AlreadyRedeemed` | [tx](https://sepolia.etherscan.io/tx/0xac935dde2650682ad435d62885ad30d3977094f9186a1dabe4b62da6a35161a0) |
| Limite diário de 5 cotas (transferências + resgates) | `dailyOutflowRemaining`; 6ª cota → `DailyOutflowLimitExceeded` | [tx que atinge 5/5](https://sepolia.etherscan.io/tx/0xf0f20e2a6880084f53d95f69bc772a53135e49da28c2bb38d70fac8f8fd7ff27) |
| Guardião inicia recuperação | `startRecovery` → `RecoveryStarted`; assinatura de não guardião → `InvalidSignature` | [tx](https://sepolia.etherscan.io/tx/0xd677ca033b9472dda26d96eba2f1c8ea9796d9afbff81aebdf420813f4c68679) |
| Prazo (timelock) | `finalizeRecovery` antes de `readyAt` → `RecoveryNotReady` | `eth_call` |
| Dona cancela | `cancelRecovery` → `RecoveryCancelled`; guardião não cancela | [tx](https://sepolia.etherscan.io/tx/0x8ca040064d9a834e6779195917ba19c6ae70ec9513b60d2af7f25ff95332d574) |
| Rotação: mesmo endereço e saldo, chave nova | `startRecovery` de novo, depois `finalizeRecovery` → `RecoveryFinalized` | [início](https://sepolia.etherscan.io/tx/0x9dd1a5bc11ac470d634d85bccd5a80da5bec3385af482e978541cfd3a90714ec) · [finalização](https://sepolia.etherscan.io/tx/0xf688ab4692eda7232b4543b0248865834d80a7b83d3836f46b20e92fd41ef076) |
| Chave nova executa; antiga não | `execute` com a chave nova; antiga → `InvalidSignature` | [tx](https://sepolia.etherscan.io/tx/0x8f71095f2356d58d208783224bf21f76db52f1c6aa2818a0db05bce38c1ec646) |

**Gás (livro do patrocínio).** Medido na Sepolia: criar conta ≈ 1,07 M; emitir ≈ 262 k; `execute` de transferência 223–517 k (mais caro quando cria saldo/slots novos); `execute` de resgate ≈ 549 k; `startRecovery` 391–489 k; `cancelRecovery` ≈ 75 k; `finalizeRecovery` ≈ 75 k; `setNav` ≈ 33 k. Deploy: fábrica ≈ 14,8 M, token ≈ 7,1 M. Escrever em slot novo custa bem mais que o esperado nesta Sepolia (precificação de crescimento de estado); a verificação P-256 usa o pré-compilado (cancelar/finalizar custam ~75 k). Com o preço de gás do dia (~0,0004 gwei), a rodada completa custou cerca de 0,0000021 ETH.

## Como reproduzir

```bash
cd web
node scripts/compile-contract.mjs        # artefatos em contracts/artifacts, ABIs em contracts/abi
node scripts/deploy-v2-contracts.mjs     # grava contracts/deployments/sepolia.json
node scripts/verify-contracts.mjs --delay=30
```

## Riscos e limites

- Sem ERC-4337: o patrocínio é um relayer simples (chave do emissor). Se o relayer cair, ninguém perde cotas, mas a operação espera; qualquer outra conta com ETH pode retransmitir a mesma asserção.
- Desafio com `nonce` único: duas operações assinadas em paralelo para a mesma conta invalidam uma à outra.
- Um guardião só (não há quórum). Um guardião comprometido pode iniciar recuperação; a defesa é o prazo e o cancelamento pela dona, então a interface precisa avisar a dona.
- O limite diário usa o relógio do bloco (UTC−3); a virada do dia não é testada na Sepolia.
- Código não auditado, para rede de teste e cotas fictícias. O código-fonte não foi verificado no Etherscan (não há chave de API configurada).

## Integração no app

| Módulo (`web/lib/`) | Papel |
|---|---|
| `chain-v2.mjs` | Endereços (padrão: `deployments/sepolia.json`), ABIs, desafios, `toWebAuthnAuth`, erros em português. |
| `account.mjs` | Uma `LinaAccount` por sessão e perfil (`lina_chain_accounts`), criada na primeira compra ou transferência recebida. Chave da dona: passkey do aparelho; nos perfis prontos, a chave de demonstração de `demo-signer.mjs`; numa carteira criada cujo perfil não tem passkey (a pessoa de confiança), uma chave de demonstração guardada pelo servidor. Monta o desafio `execute` da transferência/resgate e guarda a autorização verificada. |
| `relayer.mjs` | Envia e paga o gás: assina a transação antes de transmitir (hash salvo antes), serializa o emissor pela trava no banco, nonce = máx(RPC pendente, banco + 1), simula antes (erro decodificado), espera o bloco do recibo, grava `gas_sponsorship` e aplica a política de `LINA_SPONSORED_OPS_PER_DAY`. |
| `custody.mjs` | Libera o Pix do resgate só depois de ler o evento `Redeemed` pelo hash (recibo buscado de novo), conferindo contrato, id, conta do perfil (`isAccount`), quantidade, NAV atual e válido, `redemptions(id)` e confirmações. Pagamento único por resgate (`custody_payouts`). |
| `recovery.mjs` | Recuperação por guardião persistida em `lina_chain_recoveries` (aparelho novo → aprovação → prazo → cancelar ou finalizar). |
| `audit.mjs` | Trilha `audit_events` só de inclusão (gatilho recusa UPDATE/DELETE), cada linha com `sha256(hash anterior + payload)`. |

`passkeyChallenge`/`demoSign` de `transfer` e `redeem` devolvem o desafio `execute` (bytes32 em base64url) com um resumo legível; a API confere a asserção como qualquer passkey (origem, RP, UV, chave da dona registrada na conta) antes de retransmitir. Prova ponta a ponta: `web/scripts/verify-dificil.mjs`.
