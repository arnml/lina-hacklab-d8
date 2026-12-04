// Proves the "Difícil" on-chain behaviors on Sepolia against the contracts in contracts/deployments/sepolia.json
// (deploy them first with scripts/deploy-v2-contracts.mjs), using software passkeys (P-256 WebAuthn).
// The issuer key is only the relayer: it pays gas (sponsored gas) and mints; it never signs for holders.
// Rejections are proven with eth_call (no gas spent) and the decoded revert reason.
// Writes proofs and a gas ledger back into contracts/deployments/sepolia.json.
//   node scripts/verify-contracts.mjs [--delay=30]
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, encodeFunctionData, formatEther, http, parseEther, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { SoftPasskey } from "./software-passkey.mjs";
import { abis, cancelChallenge, challengeToBase64url, executeChallenge, recoverChallenge, toWebAuthnAuth } from "./lina-contracts.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const DELAY = BigInt(process.argv.find(arg => arg.startsWith("--delay="))?.split("=")[1] ?? 30);
const MIN_BALANCE = parseEther("0.002");
const deploymentPath = "contracts/deployments/sepolia.json";
const deployment = JSON.parse(await readFile(deploymentPath, "utf8"));
const FACTORY = deployment.contracts.LinaAccountFactory.address;
const TOKEN = deployment.contracts.LinaShareV2.address;
const privateKey = process.env.LINA_ISSUER_PRIVATE_KEY;
const issuer = privateKeyToAccount(privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`);
const transport = http(process.env.LINA_SEPOLIA_RPC_URL);
const pub = createPublicClient({ chain: sepolia, transport });
const wallet = createWalletClient({ account: issuer, chain: sepolia, transport });
const chainId = await pub.getChainId();
if (chainId !== sepolia.id) throw new Error("RPC não é Sepolia");

// Errors of all three contracts, so a revert bubbled from the token through execute() is decoded.
const errorAbi = [...abis.LinaAccount, ...abis.LinaShareV2, ...abis.LinaAccountFactory]
  .filter((item, index, all) => item.type === "error" && all.findIndex(other => other.type === "error" && other.name === item.name) === index);
const withErrors = abi => [...abi.filter(item => item.type !== "error"), ...errorAbi];
const ACCOUNT_ABI = withErrors(abis.LinaAccount);
const TOKEN_ABI = withErrors(abis.LinaShareV2);
const FACTORY_ABI = withErrors(abis.LinaAccountFactory);

const startBalance = await pub.getBalance({ address: issuer.address });
console.log(`Emissor ${issuer.address}: ${formatEther(startBalance)} ETH`);
if (startBalance < MIN_BALANCE) throw new Error("Saldo do emissor insuficiente para a verificação.");

const results = [];
const proofs = {};
const gasLedger = [];
const txUrl = hash => `${deployment.explorer}/tx/${hash}`;
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FALHA"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

// The RPC is load-balanced and the app may use the same issuer key, so the nonce is the max of our own
// counter and the node's pending count, with a retry when a lagging node makes it collide.
let nextNonce = 0;
async function send(label, request) {
  let hash;
  for (let attempt = 0; !hash; attempt++) {
    const nonce = Math.max(nextNonce, await pub.getTransactionCount({ address: issuer.address, blockTag: "pending" }));
    try {
      hash = await wallet.writeContract({ ...request, nonce });
      nextNonce = nonce + 1;
    } catch (error) {
      if (attempt >= 5 || !/underpriced|nonce too low|already known/i.test(error.details ?? error.message)) throw error;
      nextNonce = nonce + 1;
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} revertida: ${hash}`);
  while (await pub.getBlockNumber() < receipt.blockNumber + 1n) await new Promise(resolve => setTimeout(resolve, 2000));
  gasLedger.push({ operation: label, tx: hash, gasUsed: Number(receipt.gasUsed), effectiveGasPriceWei: receipt.effectiveGasPrice.toString(), costWei: (receipt.gasUsed * receipt.effectiveGasPrice).toString() });
  console.log(`     tx ${label}: ${txUrl(hash)} (gás ${receipt.gasUsed})`);
  return { hash, receipt };
}

/** Simulates the call and returns the custom error name it reverts with (or null if it would succeed). */
async function revertName(request) {
  try {
    await pub.simulateContract({ account: issuer, ...request });
    return null;
  } catch (error) {
    const revert = error instanceof BaseError ? error.walk(e => e instanceof ContractFunctionRevertedError) : null;
    return revert?.data?.errorName ?? revert?.reason ?? `desconhecido: ${error.shortMessage ?? error.message}`;
  }
}

const passkey = () => new SoftPasskey({ origin: "https://lina.test", rpID: "lina.test" });
const qOf = key => ({ qx: toHex(key.x), qy: toHex(key.y) });
const signWith = (key, challenge) => toWebAuthnAuth(key.get({ challenge: challengeToBase64url(challenge) }));
const read = (address, abi, functionName, args = []) => pub.readContract({ address, abi, functionName, args });
const nonceOf = account => read(account, ACCOUNT_ABI, "nonce");
const balanceOf = account => read(TOKEN, TOKEN_ABI, "balanceOf", [account]);
const id = () => toHex(randomBytes(32));

/** Builds the execute() request for `account`, signed by `key` over the current nonce. */
async function executeRequest(account, key, functionName, args, { nonce } = {}) {
  const data = encodeFunctionData({ abi: abis.LinaShareV2, functionName, args });
  const challenge = executeChallenge({ chainId, account, nonce: nonce ?? await nonceOf(account), target: TOKEN, data });
  return { address: account, abi: ACCOUNT_ABI, functionName: "execute", args: [TOKEN, data, signWith(key, challenge)] };
}

// ------------------------------------------------------------------ 1. accounts at predicted addresses
const guardian = passkey();
const ownerA = passkey();
const ownerB = passkey();
const newKeyB = passkey();
const G = qOf(guardian);
async function createAccount(label, key, delay) {
  const salt = id();
  const { qx, qy } = qOf(key);
  const args = [salt, qx, qy, G.qx, G.qy, delay];
  const predicted = await read(FACTORY, FACTORY_ABI, "predictAddress", args);
  const codeBefore = await pub.getCode({ address: predicted });
  const { hash, receipt } = await send(`createAccount (${label})`, { address: FACTORY, abi: FACTORY_ABI, functionName: "createAccount", args });
  // Read at the receipt's block: a load-balanced RPC may still answer "latest" from a node one block behind.
  const blockNumber = receipt.blockNumber;
  let code, eligible;
  for (let attempt = 0; attempt < 5 && !(code && eligible); attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 3000));
    try {
      code = await pub.getCode({ address: predicted, blockNumber });
      eligible = await pub.readContract({ address: FACTORY, abi: FACTORY_ABI, functionName: "isAccount", args: [predicted], blockNumber });
    } catch { /* node behind: retry */ }
  }
  check(`conta ${label} criada no endereço previsto ${predicted}`, !codeBefore && !!code && code.length > 2 && eligible);
  const again = await pub.simulateContract({ account: issuer, address: FACTORY, abi: FACTORY_ABI, functionName: "createAccount", args });
  check(`createAccount ${label} é idempotente`, again.result.toLowerCase() === predicted.toLowerCase());
  return { address: predicted, hash, salt };
}
const A = await createAccount("A", ownerA, DELAY);
const B = await createAccount("B", ownerB, DELAY);
proofs.accountCreatedAtPredictedAddress = { account: A.address, userSalt: A.salt, tx: A.hash };

// ------------------------------------------------------------------ 2. mint per order, idempotent, eligibility
const orderId = id();
const mint = await send("mintOrder 8 cotas", { address: TOKEN, abi: TOKEN_ABI, functionName: "mintOrder", args: [orderId, A.address, parseEther("8")] });
check("emissão de 8 cotas para a conta A", await balanceOf(A.address) === parseEther("8"));
proofs.mintToAccount = { orderId, account: A.address, amount: "8", tx: mint.hash };
const dupMint = await revertName({ address: TOKEN, abi: TOKEN_ABI, functionName: "mintOrder", args: [orderId, A.address, parseEther("8")] });
check("mesmo orderId não emite de novo", dupMint === "OrderAlreadyIssued", dupMint);
const mintEoa = await revertName({ address: TOKEN, abi: TOKEN_ABI, functionName: "mintOrder", args: [id(), issuer.address, parseEther("1")] });
check("emissão para endereço que não é conta Lina é recusada", mintEoa === "NotEligible", mintEoa);
proofs.mintIdempotent = { rejectedWith: dupMint, method: "eth_call" };

// ------------------------------------------------------------------ 3. execute with passkey
const transfer1Id = id();
const transfer1 = await executeRequest(A.address, ownerA, "transferOrder", [transfer1Id, B.address, parseEther("1")]);
const t1 = await send("execute transferOrder 1 cota (A→B)", transfer1);
check("transferência assinada pela passkey de A", await balanceOf(B.address) === parseEther("1") && await balanceOf(A.address) === parseEther("7"));
proofs.executeTransferWithPasskey = { from: A.address, to: B.address, amount: "1", transferId: transfer1Id, tx: t1.hash };

const replay = await revertName(transfer1);
check("assinatura repetida (replay) é recusada", replay === "InvalidSignature", replay);
const wrongKey = await revertName(await executeRequest(A.address, guardian, "transferOrder", [id(), B.address, parseEther("1")]));
check("assinatura de outra chave é recusada", wrongKey === "InvalidSignature", wrongKey);
const signedOne = await executeRequest(A.address, ownerA, "transferOrder", [id(), B.address, parseEther("1")]);
const tamperedData = encodeFunctionData({ abi: abis.LinaShareV2, functionName: "transferOrder", args: [id(), B.address, parseEther("2")] });
const tampered = await revertName({ ...signedOne, args: [TOKEN, tamperedData, signedOne.args[2]] });
check("dados alterados depois da assinatura são recusados", tampered === "InvalidSignature", tampered);
const tamperedTarget = await revertName({ ...signedOne, args: [FACTORY, signedOne.args[1], signedOne.args[2]] });
check("alvo alterado depois da assinatura é recusado", tamperedTarget === "InvalidSignature", tamperedTarget);
proofs.signatureRejections = { replay, wrongKey, tamperedData: tampered, tamperedTarget, method: "eth_call" };

// ------------------------------------------------------------------ 4. issuer cannot move holder funds
const issuerFns = abis.LinaShareV2.filter(item => item.type === "function" && item.stateMutability === "nonpayable").map(item => item.name).sort();
const issuerTransferFrom = await revertName({ address: TOKEN, abi: TOKEN_ABI, functionName: "transferFrom", args: [A.address, B.address, parseEther("1")] });
const issuerTransfer = await revertName({ address: TOKEN, abi: TOKEN_ABI, functionName: "transfer", args: [B.address, parseEther("1")] });
const issuerRedeem = await revertName({ address: TOKEN, abi: TOKEN_ABI, functionName: "redeem", args: [id(), parseEther("1")] });
const forged = { ...signedOne, args: [TOKEN, signedOne.args[1], { ...signedOne.args[2], s: toHex(1n, { size: 32 }) }] };
const issuerForged = await revertName(forged);
check("emissor não move cotas de A (transferFrom)", issuerTransferFrom === "AllowancesDisabled", issuerTransferFrom);
check("emissor só move o próprio saldo (transfer: sem saldo)", issuerTransfer === "ERC20InsufficientBalance", issuerTransfer);
check("emissor não resgata cotas alheias (redeem queima só de msg.sender)", issuerRedeem === "ERC20InsufficientBalance", issuerRedeem);
check("emissor não executa pela conta sem a passkey", issuerForged === "InvalidSignature", issuerForged);
proofs.issuerCannotMoveHolderFunds = { transferFrom: issuerTransferFrom, transfer: issuerTransfer, redeem: issuerRedeem, executeWithoutPasskey: issuerForged, stateChangingFunctions: issuerFns, method: "eth_call" };

// ------------------------------------------------------------------ 5. eligibility on transfer
const toEoa = await revertName(await executeRequest(A.address, ownerA, "transferOrder", [id(), issuer.address, parseEther("1")]));
check("transferência para endereço não elegível é recusada", toEoa === "NotEligible", toEoa);
proofs.nonEligibleRecipientRejected = { rejectedWith: toEoa, method: "eth_call" };

// ------------------------------------------------------------------ 6. NAV + redeem, idempotent
const nav = 49_120000n;
const setNav = await send("setNav R$ 49,12", { address: TOKEN, abi: TOKEN_ABI, functionName: "setNav", args: [nav] });
check("NAV publicado", await read(TOKEN, TOKEN_ABI, "navE6") === nav && await read(TOKEN, TOKEN_ABI, "navUpdatedAt") > 0n);
const redemptionId = id();
const redeemReq = await executeRequest(A.address, ownerA, "redeem", [redemptionId, parseEther("2")]);
const supplyBefore = await read(TOKEN, TOKEN_ABI, "totalSupply");
const redeemTx = await send("execute redeem 2 cotas", redeemReq);
const redeemedLogs = await pub.getContractEvents({ address: TOKEN, abi: TOKEN_ABI, eventName: "Redeemed", fromBlock: redeemTx.receipt.blockNumber, toBlock: redeemTx.receipt.blockNumber });
const redeemed = redeemedLogs.find(log => log.args.redemptionId === redemptionId);
check("resgate queima e emite Redeemed com NAV", !!redeemed && redeemed.args.account.toLowerCase() === A.address.toLowerCase() && redeemed.args.amount === parseEther("2") && redeemed.args.navE6 === nav
  && await read(TOKEN, TOKEN_ABI, "totalSupply") === supplyBefore - parseEther("2"));
const dupRedeem = await revertName(await executeRequest(A.address, ownerA, "redeem", [redemptionId, parseEther("1")]));
check("mesmo redemptionId não queima de novo", dupRedeem === "AlreadyRedeemed", dupRedeem);
proofs.setNav = { navE6: nav.toString(), tx: setNav.hash };
proofs.redeemWithNav = { account: A.address, redemptionId, amount: "2", navE6: nav.toString(), tx: redeemTx.hash };
proofs.redeemIdempotent = { rejectedWith: dupRedeem, method: "eth_call" };

// ------------------------------------------------------------------ 7. daily limit (1 + 2 spent; 2 more reaches 5)
const over = await revertName(await executeRequest(A.address, ownerA, "transferOrder", [id(), B.address, parseEther("3")]));
check("limite diário: 3 cotas com 2 restantes é recusado", over === "DailyOutflowLimitExceeded", over);
const t2 = await send("execute transferOrder 2 cotas (A→B, limite 5/5)", await executeRequest(A.address, ownerA, "transferOrder", [id(), B.address, parseEther("2")]));
const remaining = await read(TOKEN, TOKEN_ABI, "dailyOutflowRemaining", [A.address]);
const sixth = await revertName(await executeRequest(A.address, ownerA, "transferOrder", [id(), B.address, parseEther("1")]));
check("limite diário: depois de 5 cotas (transferências + resgate) a 6ª é recusada", remaining === 0n && sixth === "DailyOutflowLimitExceeded", sixth);
proofs.dailyLimit = { account: A.address, spentToday: "5 (1 transfer + 2 redeem + 2 transfer)", reachLimitTx: t2.hash, sixthShare: sixth, brasiliaDay: (await read(TOKEN, TOKEN_ABI, "brasiliaDay")).toString(), method: "tx + eth_call" };

// ------------------------------------------------------------------ 8. guardian recovery on B
const balanceB = await balanceOf(B.address);
const N = qOf(newKeyB);
const recoverReq = async (key, target = N) => ({
  address: B.address, abi: ACCOUNT_ABI, functionName: "startRecovery",
  args: [target.qx, target.qy, signWith(key, recoverChallenge({ chainId, account: B.address, nonce: await nonceOf(B.address), newQx: target.qx, newQy: target.qy }))],
});
const recoverByOwner = await revertName(await recoverReq(ownerB));
check("recuperação assinada por quem não é guardião é recusada", recoverByOwner === "InvalidSignature", recoverByOwner);
const start1 = await send("startRecovery (guardião, 1ª)", await recoverReq(guardian));
const early = await revertName({ address: B.address, abi: ACCOUNT_ABI, functionName: "finalizeRecovery" });
check("finalizar antes do prazo é recusado", early === "RecoveryNotReady", early);
const cancelReq = async key => ({
  address: B.address, abi: ACCOUNT_ABI, functionName: "cancelRecovery",
  args: [signWith(key, cancelChallenge({ chainId, account: B.address, nonce: await nonceOf(B.address), pendingQx: N.qx, pendingQy: N.qy }))],
});
const cancelByGuardian = await revertName(await cancelReq(guardian));
check("guardião não cancela no lugar da dona", cancelByGuardian === "InvalidSignature", cancelByGuardian);
const cancel = await send("cancelRecovery (passkey da dona)", await cancelReq(ownerB));
check("dona cancelou a recuperação", await read(B.address, ACCOUNT_ABI, "recoveryReadyAt") === 0n);
const start2 = await send("startRecovery (guardião, 2ª)", await recoverReq(guardian));
const readyAt = await read(B.address, ACCOUNT_ABI, "recoveryReadyAt");
console.log(`     aguardando o prazo de ${DELAY}s (readyAt ${readyAt})…`);
for (;;) {
  const block = await pub.getBlock();
  if (block.timestamp >= readyAt) break;
  await new Promise(resolve => setTimeout(resolve, 6000));
}
const finalize = await send("finalizeRecovery (qualquer pessoa)", { address: B.address, abi: ACCOUNT_ABI, functionName: "finalizeRecovery" });
const [qx, qy] = await Promise.all([read(B.address, ACCOUNT_ABI, "ownerQx"), read(B.address, ACCOUNT_ABI, "ownerQy")]);
check("recuperação trocou a chave mantendo endereço e saldo", qx === N.qx && qy === N.qy && await balanceOf(B.address) === balanceB);
const oldKey = await revertName(await executeRequest(B.address, ownerB, "transferOrder", [id(), A.address, parseEther("1")]));
check("chave antiga não executa mais", oldKey === "InvalidSignature", oldKey);
const newKeyTx = await send("execute transferOrder 1 cota com a chave nova (B→A)", await executeRequest(B.address, newKeyB, "transferOrder", [id(), A.address, parseEther("1")]));
check("chave nova executa", await balanceOf(B.address) === balanceB - parseEther("1"));
proofs.recovery = {
  account: B.address, delaySeconds: Number(DELAY),
  nonGuardianStart: recoverByOwner, finalizeBeforeDelay: early, guardianCancel: cancelByGuardian, oldKeyAfterRotation: oldKey,
  startTx: start1.hash, cancelTx: cancel.hash, restartTx: start2.hash, finalizeTx: finalize.hash, newKeyExecuteTx: newKeyTx.hash,
};

// ------------------------------------------------------------------ report
const endBalance = await pub.getBalance({ address: issuer.address });
const failed = results.filter(result => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} verificações OK. Gasto: ${formatEther(startBalance - endBalance)} ETH; restante ${formatEther(endBalance)} ETH.`);
deployment.verification = {
  ranAt: new Date().toISOString(), script: "web/scripts/verify-contracts.mjs", passed: results.length - failed.length, total: results.length,
  checks: results, proofs, gasLedger, issuerBalanceAfterWei: endBalance.toString(),
};
await writeFile(deploymentPath, `${JSON.stringify(deployment, null, 2)}\n`);
console.log(`Provas gravadas em ${deploymentPath}`);
