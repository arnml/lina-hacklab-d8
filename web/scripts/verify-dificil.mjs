// End-to-end proof of the "Difícil" level against a running server in Sepolia mode with the v2 contracts:
//   purchase → mint to the profile's LinaAccount; transfer and redemption signed by the passkey over the on-chain
//   execute challenge; wrong / replayed signatures refused; daily limit (on-chain revert via eth_call, no gas);
//   custody payout only after the verified Redeemed event (forged evidence refused), idempotent payout;
//   gas ledger rows; guardian recovery with cancel, then full recovery (same address, new key works, old fails);
//   a ready-made demo profile signing with its server-held demo keys; hash-chained audit trail.
// Run the server with LINA_CHAIN_MODE=sepolia and a short LINA_RECOVERY_DELAY_SECONDS (e.g. 30), then:
//   LINA_TEST_URL=http://localhost:3118 node scripts/verify-dificil.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { encodeFunctionData, formatEther, parseEther, toHex } from "viem";
import { ABI, decodeRevert, executeChallenge, toWebAuthnAuth, v2 } from "../lib/chain-v2.mjs";
import { database } from "../lib/db.mjs";
import { SoftPasskey, createSigner, targetFor } from "./software-passkey.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
assert.equal(process.env.LINA_CHAIN_MODE, "sepolia", "Rode com LINA_CHAIN_MODE=sepolia.");
const BASE_URL = process.env.LINA_TEST_URL ?? "http://localhost:3118";
const ENDPOINT = `${BASE_URL}/api/demo`;
const url = new URL(BASE_URL);
const { publicClient, account: issuer, token, factory } = v2();
const sql = database();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const shares = n => parseEther(String(n));
const proofs = {};
const tx = hash => `https://sepolia.etherscan.io/tx/${hash}`;
const step = (name, detail = "") => console.log(`OK   ${name}${detail ? ` — ${detail}` : ""}`);

function client() {
  let cookie;
  const call = async body => {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, data: await response.json() };
  };
  return { call, signer: createSigner({ call, origin: url.origin, rpID: url.hostname }) };
}
const until = async (fn, ok, tries = 25, wait = 4000) => {
  let last;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await sleep(wait);
  }
  throw new Error(`sem progresso: ${JSON.stringify(last?.data ?? last).slice(0, 300)}`);
};
const balanceOf = address => publicClient.readContract({ address: token, abi: ABI.token, functionName: "balanceOf", args: [address] });
const accountRead = (address, functionName) => publicClient.readContract({ address, abi: ABI.account, functionName });
async function simulateExecute(account, key, functionName, args) {
  const data = encodeFunctionData({ abi: ABI.token, functionName, args });
  const nonce = await accountRead(account, "nonce");
  const challenge = executeChallenge({ account, nonce, target: token, data });
  const auth = toWebAuthnAuth(key.get({ challenge: Buffer.from(challenge.slice(2), "hex").toString("base64url") }));
  try {
    await publicClient.simulateContract({ account: issuer, address: account, abi: ABI.account, functionName: "execute", args: [token, data, auth] });
    return null;
  } catch (error) {
    return decodeRevert(error)?.name ?? "desconhecido";
  }
}

const ethBefore = await publicClient.getBalance({ address: issuer.address });
console.log(`Emissor ${issuer.address}: ${formatEther(ethBefore)} ETH`);

// ------------------------------------------------------------------ A. created wallet with device passkeys
const { call, signer } = client();
assert.equal((await call({ action: "signIn", displayName: "Teste Difícil" })).status, 200);
await signer.prove("guardian", { action: "enroll" }); // the trusted person registers a passkey first → guardian key of Luiza's account
const signedCall = async (body, profile = "luiza") => call({ ...body, profileId: profile, passkey: await signer.prove(profile, targetFor(body)) });

const created = await signedCall({ action: "create", quantity: 6 });
assert.equal(created.status, 201);
const { orderId } = created.data;
assert.equal((await call({ action: "pay", orderId, profileId: "luiza" })).status, 200);
const registered = await until(() => call({ action: "register", orderId, profileId: "luiza" }), r => r.status === 200);
const account = registered.data.chainAddress;
assert.equal(registered.data.chainVersion, "v2");
assert.equal(await balanceOf(account), shares(6), "a compra emite para a LinaAccount");
assert.equal(await publicClient.readContract({ address: factory, abi: ABI.factory, functionName: "isAccount", args: [account] }), true);
assert.equal((await accountRead(account, "ownerQx")).toLowerCase(), toHex(signer.keyFor("luiza").x).toLowerCase(), "dona = passkey da Luiza");
assert.equal((await accountRead(account, "guardianQx")).toLowerCase(), toHex(signer.keyFor("guardian").x).toLowerCase(), "guardião = passkey da pessoa de confiança");
proofs.mint = tx(registered.data.orders.find(order => order.id === orderId).chainTxHash);
step("compra → cotas emitidas para a conta inteligente", `${account} ${proofs.mint}`);

// Transfer 1 share, signed by the passkey over the execute challenge; two concurrent confirmations move it once.
const transferId = randomUUID();
const transferBody = { action: "transfer", transferId, quantity: 1, toIdentity: "guardian", profileId: "luiza" };
const challenge = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor(transferBody) });
assert.equal(challenge.data.kind, "sign");
assert.equal(challenge.data.onChain, true);
assert.match(challenge.data.summary, /Transferir 1 cota/);
const nonceBefore = await accountRead(account, "nonce");
const expected = executeChallenge({ account, nonce: nonceBefore, target: token, data: encodeFunctionData({ abi: ABI.token, functionName: "transferOrder", args: [(await import("../lib/chain-v2.mjs")).opKeyBytes("transfer", transferId), (await call({ action: "dificilStatus", profileId: "guardian" })).data.account.address, shares(1)] }) });
assert.equal(challenge.data.options.challenge, Buffer.from(expected.slice(2), "hex").toString("base64url"), "o desafio é o execute challenge do contrato");
const transferProof = { challengeId: challenge.data.challengeId, response: signer.keyFor("luiza").get(challenge.data.options) };
const racing = await Promise.all([call({ ...transferBody, passkey: transferProof }), call({ ...transferBody, passkey: transferProof })]);
assert.ok(racing.every(r => r.status === 200 || r.status === 503), JSON.stringify(racing.map(r => r.data.error)));
const settled = racing.find(r => r.status === 200) ?? await until(() => call({ ...transferBody, passkey: transferProof }), r => r.status === 200);
const transferTx = settled.data.transfers.find(item => item.id === transferId).chainTxHash;
assert.equal(await balanceOf(account), shares(5));
assert.equal((await sql`SELECT count(*)::int AS n FROM lina_chain_relays WHERE op_key = ${`transfer:${transferId}`}`)[0].n, 1, "uma única transação");
proofs.transfer = tx(transferTx);
step("transferência assinada pela passkey no registro público (confirmação dupla → uma transação)", proofs.transfer);

// Wrong key and replay are refused (API) and InvalidSignature on-chain (eth_call, no gas).
const impostor = new SoftPasskey({ origin: url.origin, rpID: url.hostname });
impostor.credentialId = signer.keyFor("luiza").credentialId;
const otherTransfer = { action: "transfer", transferId: randomUUID(), quantity: 1, toIdentity: "guardian", profileId: "luiza" };
const c2 = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor(otherTransfer) });
assert.equal((await call({ ...otherTransfer, passkey: { challengeId: c2.data.challengeId, response: impostor.get(c2.data.options) } })).status, 401, "chave errada recusada");
assert.equal((await call({ ...otherTransfer, passkey: transferProof })).status, 401, "assinatura reaproveitada recusada");
assert.equal(await simulateExecute(account, impostor, "transferOrder", [toHex(randomUUID().padEnd(32, "x").slice(0, 32)), account, shares(1)]), "InvalidSignature");
const replayAuth = toWebAuthnAuth(transferProof.response);
const replayData = encodeFunctionData({ abi: ABI.token, functionName: "transferOrder", args: [(await import("../lib/chain-v2.mjs")).opKeyBytes("transfer", randomUUID()), (await call({ action: "dificilStatus", profileId: "guardian" })).data.account.address, shares(1)] });
let replayError;
try { await publicClient.simulateContract({ account: issuer, address: account, abi: ABI.account, functionName: "execute", args: [token, replayData, replayAuth] }); } catch (error) { replayError = decodeRevert(error)?.name; }
assert.equal(replayError, "InvalidSignature", "replay no contrato");
step("assinatura errada e reaproveitada recusadas (API 401; contrato InvalidSignature)");

// Redemption of 2 shares: Pix released only after the custody bridge verified the Redeemed event.
const redemptionId = randomUUID();
const redeemBody = { action: "redeem", redemptionId, quantity: 2 };
assert.equal((await signedCall(redeemBody)).status, 200);
assert.equal((await call({ action: "continueRedemption", redemptionId, profileId: "luiza" })).data.redemptions.find(r => r.id === redemptionId).state, "verified");
const forgedBefore = await call({ action: "custodyVerify", redemptionId, txHash: transferTx, profileId: "luiza" });
assert.equal(forgedBefore.data.ok, false, "evidência de outra transação recusada");
const done = await until(() => call({ action: "continueRedemption", redemptionId, profileId: "luiza" }),
  r => r.status === 200 && ["pix_credited", "finalized"].includes(r.data.redemptions.find(x => x.id === redemptionId)?.state), 30, 4000);
const burnTx = done.data.redemptions.find(r => r.id === redemptionId).burnTxHash;
assert.equal(await balanceOf(account), shares(3));
const custody = await call({ action: "custodyStatus", redemptionId, profileId: "luiza" });
assert.equal(custody.data.released, true);
assert.ok(custody.data.checks.every(item => item.ok));
await call({ action: "continueRedemption", redemptionId, profileId: "luiza" });
await call({ action: "continueRedemption", redemptionId, profileId: "luiza" });
assert.equal((await sql`SELECT count(*)::int AS n FROM lina_demo_pix_ledger WHERE redemption_id = ${redemptionId}::uuid AND entry_type = 'credit'`)[0].n, 1, "Pix creditado uma vez");
assert.equal((await sql`SELECT count(*)::int AS n FROM custody_payouts WHERE redemption_id = ${redemptionId}::uuid`)[0].n, 1, "liberação única");
const forgedAmount = (await import("../lib/custody.mjs")).verifyRedemptionEvidence;
const sessionRow = (await sql`SELECT session_id AS s FROM lina_chain_accounts WHERE lower(address) = lower(${account})`)[0];
const wrongQty = await forgedAmount({ sessionId: sessionRow.s, identityId: "luiza", redemptionId, quantity: 3, txHash: burnTx });
assert.equal(wrongQty.ok, false, "quantidade divergente recusada");
const wrongProfile = await forgedAmount({ sessionId: sessionRow.s, identityId: "guardian", redemptionId, quantity: 2, txHash: burnTx });
assert.equal(wrongProfile.ok, false, "conta de outro perfil recusada");
proofs.redeem = tx(burnTx);
step("resgate assinado pela passkey; Pix só após conferência do evento; liberação idempotente; evidência forjada recusada", proofs.redeem);

// Daily limit: 3 of 5 used. Server pre-check refuses 3 more; the contract itself reverts (eth_call).
const overLimit = { action: "transfer", transferId: randomUUID(), quantity: 3, toIdentity: "guardian" };
const limitResponse = await signedCall(overLimit);
assert.equal(limitResponse.status, 429, JSON.stringify(limitResponse.data));
const guardianAccount = (await call({ action: "dificilStatus", profileId: "guardian" })).data.account.address;
assert.equal(await simulateExecute(account, signer.keyFor("luiza"), "transferOrder", [(await import("../lib/chain-v2.mjs")).opKeyBytes("transfer", randomUUID()), guardianAccount, shares(3)]), "DailyOutflowLimitExceeded");
step("limite diário: pré-checagem do servidor (429) e revert DailyOutflowLimitExceeded no contrato");

// Gas ledger and audit trail.
const ledger = (await call({ action: "gasLedger", allProfiles: true, profileId: "luiza" })).data;
assert.ok(ledger.rows.length >= 4, `livro de gás com ${ledger.rows.length} linhas`);
assert.ok(ledger.rows.every(row => BigInt(row.costWei) === BigInt(row.gasUsed) * BigInt(row.effectiveGasPriceWei)));
const trail = (await call({ action: "auditTrail", subjectId: redemptionId, profileId: "luiza" })).data;
for (const type of ["redemption_executed", "redemption_verified", "payout_released"]) assert.ok(trail.events.some(e => e.type === type), type);
assert.equal(trail.integrity.valid, true, "cadeia de auditoria íntegra");
step("livro de taxa de rede e trilha de auditoria encadeada", `${ledger.rows.length} transações patrocinadas; ${trail.integrity.checked} eventos conferidos`);

// ------------------------------------------------------------------ recovery: cancel, then complete
async function newDevice() {
  const begin = await call({ action: "recoveryBegin", profileId: "luiza", deviceLabel: "Celular novo" });
  assert.equal(begin.status, 200, JSON.stringify(begin.data));
  const key = new SoftPasskey({ origin: url.origin, rpID: url.hostname });
  const reg = await call({ action: "recoveryRegisterDevice", profileId: "luiza", recoveryId: begin.data.recoveryId, passkey: { response: key.create(begin.data.options) } });
  assert.equal(reg.data.recovery.state, "waiting_guardian");
  return { recoveryId: begin.data.recoveryId, key };
}
async function guardianApproves(recoveryId) {
  const view = await call({ action: "recoveryStatus", profileId: "guardian" });
  assert.equal(view.data.recovery.role, "guardian");
  assert.ok(view.data.recovery.summary.includes("Celular novo"));
  const ch = await call({ action: "recoveryChallenge", profileId: "guardian", recoveryId, step: "approve" });
  assert.equal(ch.data.kind, "sign");
  const approved = await call({ action: "recoveryApprove", profileId: "guardian", recoveryId, passkey: { challengeId: ch.data.challengeId, response: signer.keyFor("guardian").get(ch.data.options) } });
  assert.equal(approved.status, 200, JSON.stringify(approved.data));
  assert.equal(approved.data.recovery.state, "waiting_delay");
  return approved.data.recovery;
}
const first = await newDevice();
const pending = await guardianApproves(first.recoveryId);
const cancelCh = await call({ action: "recoveryChallenge", profileId: "luiza", recoveryId: first.recoveryId, step: "cancel" });
const cancelled = await call({ action: "recoveryCancel", profileId: "luiza", recoveryId: first.recoveryId, passkey: { challengeId: cancelCh.data.challengeId, response: signer.keyFor("luiza").get(cancelCh.data.options) } });
assert.equal(cancelled.data.recovery.state, "cancelled", JSON.stringify(cancelled.data));
assert.equal(await accountRead(account, "recoveryReadyAt"), 0n);
proofs.recoveryCancelled = { start: pending.startTxUrl, cancel: cancelled.data.recovery.cancelTxUrl };
step("recuperação aprovada pela pessoa de confiança e cancelada pelo aparelho antigo", proofs.recoveryCancelled.cancel);

const second = await newDevice();
const window = await guardianApproves(second.recoveryId);
const early = await call({ action: "recoveryFinalize", profileId: "luiza", recoveryId: second.recoveryId });
assert.equal(early.data.code, "RECOVERY_NOT_READY");
const finalized = await until(() => call({ action: "recoveryFinalize", profileId: "luiza", recoveryId: second.recoveryId }), r => r.status === 200, 40, 5000);
assert.equal(finalized.data.recovery.state, "completed");
assert.equal((await accountRead(account, "ownerQx")).toLowerCase(), toHex(second.key.x).toLowerCase(), "chave nova na mesma conta");
assert.equal(await balanceOf(account), shares(3), "mesmo endereço, mesmo saldo");
assert.equal(await simulateExecute(account, signer.keyFor("luiza"), "transferOrder", [(await import("../lib/chain-v2.mjs")).opKeyBytes("transfer", randomUUID()), guardianAccount, shares(1)]), "InvalidSignature", "chave antiga falha");
const afterBody = { action: "transfer", transferId: randomUUID(), quantity: 1, toIdentity: "guardian", profileId: "luiza" };
const afterCh = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor(afterBody) });
assert.equal(afterCh.data.options.allowCredentials[0].id, Buffer.from(second.key.credentialId).toString("base64url"));
const oldTry = await call({ ...afterBody, passkey: { challengeId: afterCh.data.challengeId, response: signer.keyFor("luiza").get(afterCh.data.options) } });
assert.equal(oldTry.status, 401, "aparelho antigo recusado pela API");
const afterCh2 = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor(afterBody) });
const newWorks = await call({ ...afterBody, passkey: { challengeId: afterCh2.data.challengeId, response: second.key.get(afterCh2.data.options) } });
assert.equal(newWorks.status, 200, JSON.stringify(newWorks.data));
assert.equal(await balanceOf(account), shares(2));
proofs.recovery = { start: window.startTxUrl, finalize: finalized.data.recovery.finalizeTxUrl, newKeyTransfer: tx(newWorks.data.transfers.find(t => t.id === afterBody.transferId).chainTxHash) };
step("recuperação concluída: mesmo endereço e saldo, chave nova funciona, antiga falha", proofs.recovery.finalize);

// ------------------------------------------------------------------ B. ready-made demo profile (server-held demo keys)
const demo = client();
assert.equal((await demo.call({ action: "signIn" })).status, 200);
const demoSigned = async body => {
  const signedDemo = await demo.call({ action: "demoSign", profileId: "luiza", target: targetFor(body) });
  assert.equal(signedDemo.data.kind, "demo", JSON.stringify(signedDemo.data));
  return demo.call({ ...body, profileId: "luiza", passkey: signedDemo.data.proof });
};
const demoOrder = await demoSigned({ action: "create", quantity: 2 });
await demo.call({ action: "pay", orderId: demoOrder.data.orderId, profileId: "luiza" });
const demoReg = await until(() => demo.call({ action: "register", orderId: demoOrder.data.orderId, profileId: "luiza" }), r => r.status === 200);
const demoTransfer = await demoSigned({ action: "transfer", transferId: randomUUID(), quantity: 1, toIdentity: "guardian" });
assert.equal(demoTransfer.status, 200, JSON.stringify(demoTransfer.data));
assert.equal(await balanceOf(demoReg.data.chainAddress), shares(1));
proofs.demoTransfer = tx(demoTransfer.data.transfers[0].chainTxHash);
step("perfil pronto: chave de demonstração do servidor é a dona da conta e assina o execute", proofs.demoTransfer);

const ethAfter = await publicClient.getBalance({ address: issuer.address });
console.log(JSON.stringify({ ok: true, account, proofs, issuerEth: { before: formatEther(ethBefore), after: formatEther(ethAfter), spent: formatEther(ethBefore - ethAfter) } }, null, 2));
