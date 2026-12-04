// Sponsored-gas relayer: the issuer key sends every v2 transaction and pays the network fee.
//
// Guarantees:
// - One row per operation key in lina_chain_relays. The transaction is signed locally first, so its hash is
//   stored BEFORE broadcast: a lost response or a crash never loses track of a sent transaction, and a retry
//   rebroadcasts the same signed bytes (same nonce) instead of sending a second one.
// - Issuer sends are serialized by the shared DB lock (lina_demo_chain_issuer_lock, held only while signing and
//   broadcasting). The nonce is max(RPC pending count, highest live nonce in the DB + 1), so a lagging RPC node
//   cannot make two sends collide; "nonce too low" / "already known" bump and re-sign.
// - Every call is simulated first (eth_call) so a revert (InvalidSignature, DailyOutflowLimitExceeded…) is
//   decoded without spending gas.
// - After the receipt, waits until the RPC head reaches the receipt block (load-balanced RPC lag).
// - Each mined transaction is written to the gas_sponsorship ledger. A simple paymaster policy limits user
//   operations per profile per Brasília day (LINA_SPONSORED_OPS_PER_DAY, default 30).
import { randomUUID } from "node:crypto";
import { encodeFunctionData, formatEther, keccak256, parseEther } from "viem";
import { auditSafe } from "./audit.mjs";
import { chainError, decodeRevert, pendingError, safeDetail, sleep, txUrl, v2 } from "./chain-v2.mjs";
import { database } from "./db.mjs";

const LOCK_WAIT_MS = 25_000;
const RECEIPT_TIMEOUT_MS = 40_000;
const BRASILIA_TODAY = "(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')";

export function sponsorPolicy() {
  const perDay = Number(process.env.LINA_SPONSORED_OPS_PER_DAY ?? 30);
  return { perDay: Number.isInteger(perDay) && perDay > 0 ? perDay : 30 };
}
const ethBrl = () => Number(process.env.LINA_ETH_BRL ?? 20000) || 20000;

async function acquireLock(sql) {
  const token = randomUUID();
  const deadline = Date.now() + LOCK_WAIT_MS;
  while (Date.now() < deadline) {
    const [lock] = await sql`UPDATE lina_demo_chain_issuer_lock SET lock_token = ${token}::uuid, locked_until = now() + interval '30 seconds'
      WHERE id = 1 AND (lock_token IS NULL OR locked_until < now()) RETURNING id`;
    if (lock) return token;
    await sleep(400 + Math.random() * 600);
  }
  throw Object.assign(new Error("Outra operação está sendo enviada ao registro público. Tente de novo em instantes."), { code: "RELAYER_BUSY", status: 503 });
}
const releaseLock = (sql, token) => sql`UPDATE lina_demo_chain_issuer_lock SET lock_token = NULL, locked_until = NULL WHERE id = 1 AND lock_token = ${token}::uuid`;

const relayRow = async (sql, opKey) => (await sql`SELECT op_key AS "opKey", session_id AS "sessionId", identity_id AS "identityId", operation, category, account,
    tx_hash AS "txHash", raw_tx AS "rawTx", nonce, state, block_number AS "blockNumber", updated_at AS "updatedAt"
  FROM lina_chain_relays WHERE op_key = ${opKey}`)[0] ?? null;

/** Ops already relayed today for this profile (paymaster policy). Only "user" operations count. */
export async function sponsoredToday(sessionId, identityId) {
  const [row] = await database()`SELECT count(*)::int AS used FROM lina_chain_relays
    WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND category = 'user' AND state <> 'dropped'
      AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')`;
  return row.used;
}

async function recordGas(sql, row, receipt) {
  const cost = receipt.gasUsed * receipt.effectiveGasPrice;
  const brl = Number(formatEther(cost)) * ethBrl();
  const [inserted] = await sql`INSERT INTO gas_sponsorship (session_id, identity_id, operation, category, op_key, tx_hash, block_number, gas_used, effective_gas_price_wei, cost_wei, cost_brl)
    VALUES (${row.sessionId}::uuid, ${row.identityId}, ${row.operation}, ${row.category}, ${row.opKey}, ${receipt.transactionHash}, ${receipt.blockNumber.toString()}::bigint,
      ${receipt.gasUsed.toString()}::numeric, ${receipt.effectiveGasPrice.toString()}::numeric, ${cost.toString()}::numeric, ${brl.toFixed(8)}::numeric)
    ON CONFLICT (tx_hash) DO NOTHING RETURNING id`;
  if (inserted && row.sessionId) {
    await auditSafe({ sessionId: row.sessionId, identityId: row.identityId, subjectType: "gas", subjectId: row.opKey, eventType: "gas_sponsored",
      data: { operation: row.operation, txHash: receipt.transactionHash, gasUsed: receipt.gasUsed.toString(), costWei: cost.toString() }, dedupeKey: `gas:${receipt.transactionHash}` });
  }
}

/** Waits until the RPC head has `blockNumber` (a load-balanced RPC may answer from a node one block behind). */
export async function waitForHead(blockNumber, maxMs = 15_000) {
  const { publicClient } = v2();
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (await publicClient.getBlockNumber({ cacheTime: 0 }) >= BigInt(blockNumber)) return;
    await sleep(1500);
  }
}

async function confirm(sql, row) {
  const { publicClient } = v2();
  let receipt = await publicClient.getTransactionReceipt({ hash: row.txHash }).catch(() => null);
  if (!receipt) {
    if (row.rawTx) await publicClient.sendRawTransaction({ serializedTransaction: row.rawTx }).catch(() => null);
    try {
      receipt = await publicClient.waitForTransactionReceipt({ hash: row.txHash, timeout: RECEIPT_TIMEOUT_MS, pollingInterval: 2000 });
    } catch {
      // Not mined yet. If the issuer nonce moved past this transaction without it, it was dropped/replaced.
      const mined = await publicClient.getTransactionCount({ address: v2().account.address, blockTag: "latest" }).catch(() => null);
      const known = await publicClient.getTransaction({ hash: row.txHash }).catch(() => null);
      if (mined !== null && Number(row.nonce) < mined && !known) {
        await sql`UPDATE lina_chain_relays SET state = 'dropped', updated_at = now() WHERE op_key = ${row.opKey} AND tx_hash = ${row.txHash}`;
        return null;
      }
      throw pendingError();
    }
  }
  await waitForHead(receipt.blockNumber);
  const state = receipt.status === "success" ? "mined" : "reverted";
  await sql`UPDATE lina_chain_relays SET state = ${state}, block_number = ${receipt.blockNumber.toString()}::bigint, updated_at = now()
    WHERE op_key = ${row.opKey} AND tx_hash = ${row.txHash}`;
  await recordGas(sql, row, receipt);
  if (state === "reverted") throw Object.assign(chainError(null, "A operação foi recusada pelo registro público."), { receipt, final: true });
  return receipt;
}

/**
 * Sends (or resumes) one sponsored transaction identified by `opKey` and resolves to its successful receipt.
 * `request` = { address, abi, functionName, args }. `category` = "user" (counts toward the per-profile policy)
 * or "issuer" (mint, account creation, NAV: duties of the issuer, never refused by the policy).
 * `isDone` (optional) tells whether the effect already exists on-chain without this row (then resolves null).
 */
export async function relay({ opKey, sessionId = null, identityId = null, operation, category = "user", account = null, request, isDone }) {
  const sql = database();
  const { publicClient, account: issuer } = v2();
  let row = await relayRow(sql, opKey);
  if (row?.state === "mined") return publicClient.getTransactionReceipt({ hash: row.txHash });
  if (row?.state === "reverted") throw chainError(null, "A operação foi recusada pelo registro público.");
  if (row && (row.state === "signed" || row.state === "broadcast")) {
    const receipt = await confirm(sql, row);
    if (receipt) return receipt;
    row = await relayRow(sql, opKey);
  }

  // Fresh send (or re-send after a dropped transaction). Simulate first: decoded revert, no gas spent.
  try {
    await publicClient.simulateContract({ account: issuer, ...request });
  } catch (error) {
    const decoded = decodeRevert(error);
    if (isDone && await isDone().catch(() => false)) return null;
    if (decoded) throw chainError(decoded);
    console.error("Lina relay simulation failed", { operation, detail: safeDetail(error) });
    throw Object.assign(new Error("Não foi possível consultar o registro público. Tente de novo."), { code: "CHAIN_RPC", status: 503 });
  }
  if (category === "user" && !row) {
    const used = await sponsoredToday(sessionId, identityId);
    const { perDay } = sponsorPolicy();
    if (used >= perDay) {
      throw Object.assign(new Error(`A Lina já pagou a taxa de rede de ${perDay} operações deste perfil hoje. O limite renova à meia-noite de Brasília.`), { code: "SPONSOR_LIMIT", status: 429, final: true });
    }
  }

  const data = encodeFunctionData({ abi: request.abi, functionName: request.functionName, args: request.args });
  const [gasEstimate, fees, balance] = await Promise.all([
    publicClient.estimateContractGas({ account: issuer, ...request }),
    publicClient.estimateFeesPerGas(),
    publicClient.getBalance({ address: issuer.address }),
  ]);
  const gas = (gasEstimate * 13n) / 10n + 20_000n;
  const maxPriorityFeePerGas = fees.maxPriorityFeePerGas ?? 1_000_000n;
  const maxFeePerGas = (fees.maxFeePerGas ?? fees.gasPrice) * 2n + maxPriorityFeePerGas;
  const reserve = process.env.LINA_ISSUER_MIN_BALANCE_WEI ? BigInt(process.env.LINA_ISSUER_MIN_BALANCE_WEI) : parseEther("0.002");
  if (balance < reserve + gas * maxFeePerGas) {
    throw Object.assign(new Error("A Lina está sem saldo para pagar a taxa de rede agora. Tente mais tarde."), { code: "RELAYER_UNFUNDED", status: 503 });
  }

  const lock = await acquireLock(sql);
  let sent = null;
  try {
    const current = await relayRow(sql, opKey);
    if (current && current.state !== "dropped") sent = current; // another request sent it while we waited
    else {
      const [{ maxNonce }] = await sql`SELECT max(nonce) AS "maxNonce" FROM lina_chain_relays
        WHERE state IN ('signed', 'broadcast', 'mined', 'reverted') AND updated_at > now() - interval '2 hours'`;
      let nonce = Math.max(await publicClient.getTransactionCount({ address: issuer.address, blockTag: "pending", cacheTime: 0 }), maxNonce === null ? 0 : Number(maxNonce) + 1);
      for (let attempt = 0; !sent; attempt++) {
        const rawTx = await issuer.signTransaction({ chainId: publicClient.chain.id, type: "eip1559", to: request.address, data, gas, maxFeePerGas, maxPriorityFeePerGas, nonce });
        const txHash = keccak256(rawTx);
        await sql`INSERT INTO lina_chain_relays (op_key, session_id, identity_id, operation, category, account, target, tx_hash, raw_tx, nonce, state)
          VALUES (${opKey}, ${sessionId}::uuid, ${identityId}, ${operation}, ${category}, ${account}, ${request.address}, ${txHash}, ${rawTx}, ${nonce}, 'signed')
          ON CONFLICT (op_key) DO UPDATE SET tx_hash = EXCLUDED.tx_hash, raw_tx = EXCLUDED.raw_tx, nonce = EXCLUDED.nonce, state = 'signed', block_number = NULL, updated_at = now()`;
        try {
          await publicClient.sendRawTransaction({ serializedTransaction: rawTx });
          await sql`UPDATE lina_chain_relays SET state = 'broadcast', updated_at = now() WHERE op_key = ${opKey} AND tx_hash = ${txHash}`;
          sent = await relayRow(sql, opKey);
        } catch (error) {
          const detail = `${error?.details ?? ""} ${error?.shortMessage ?? ""} ${error?.message ?? ""}`;
          if (/already known/i.test(detail)) {
            await sql`UPDATE lina_chain_relays SET state = 'broadcast', updated_at = now() WHERE op_key = ${opKey} AND tx_hash = ${txHash}`;
            sent = await relayRow(sql, opKey);
          } else if (attempt < 5 && /nonce too low|underpriced|nonce.*(used|low)/i.test(detail)) {
            nonce += 1;
          } else {
            await sql`UPDATE lina_chain_relays SET state = 'dropped', updated_at = now() WHERE op_key = ${opKey} AND tx_hash = ${txHash}`;
            console.error("Lina relay broadcast failed", { operation, detail: safeDetail(error) });
            throw Object.assign(new Error("Não foi possível enviar ao registro público. Tente de novo."), { code: "CHAIN_BROADCAST", status: 503 });
          }
        }
      }
    }
  } finally {
    await releaseLock(sql, lock);
  }
  const receipt = await confirm(sql, sent);
  if (!receipt) throw pendingError();
  return receipt;
}

/** Relay rows still in flight for an account (one signed operation at a time per account nonce). */
export async function inFlightForAccount(account) {
  const rows = await database()`SELECT op_key AS "opKey" FROM lina_chain_relays
    WHERE lower(account) = lower(${account}) AND state IN ('signed', 'broadcast') AND updated_at > now() - interval '10 minutes'`;
  return rows.map(row => row.opKey);
}

/** Last mined block touching an account (to wait for the RPC head before reading its nonce). */
export async function lastBlockForAccount(account) {
  const [row] = await database()`SELECT max(block_number) AS block FROM lina_chain_relays WHERE lower(account) = lower(${account}) AND state = 'mined'`;
  return row?.block ? BigInt(row.block) : null;
}

/** Ledger for the UI ("Taxa de rede paga pela Lina"). */
export async function gasLedger(sessionId, identityId = null) {
  const sql = database();
  const rows = await sql`SELECT identity_id AS "identityId", operation, category, tx_hash AS "txHash", gas_used::text AS "gasUsed",
      effective_gas_price_wei::text AS "effectiveGasPriceWei", cost_wei::text AS "costWei", cost_brl::float8 AS "costBrl", created_at AS "createdAt"
    FROM gas_sponsorship WHERE session_id = ${sessionId}::uuid AND (${identityId}::text IS NULL OR identity_id = ${identityId}::text)
    ORDER BY id DESC LIMIT 100`;
  const totalWei = rows.reduce((sum, row) => sum + BigInt(row.costWei), 0n);
  const { perDay } = sponsorPolicy();
  const used = identityId ? await sponsoredToday(sessionId, identityId) : null;
  return {
    title: "Taxa de rede paga pela Lina",
    rows: rows.map(row => ({ ...row, txUrl: txUrl(row.txHash) })),
    totals: { count: rows.length, costWei: totalWei.toString(), costEth: formatEther(totalWei), costBrl: rows.reduce((sum, row) => sum + Number(row.costBrl), 0) },
    policy: { perDay, usedToday: used, remainingToday: used === null ? null : Math.max(0, perDay - used), note: "A Lina paga a taxa de rede das suas operações. Limite por perfil, renovado à meia-noite de Brasília." },
    ethBrlRate: ethBrl(),
  };
}

export { BRASILIA_TODAY };
