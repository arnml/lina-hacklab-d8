// Custody bridge: the simulated redemption Pix is released ONLY after the Lina reads the `Redeemed` event
// from the public registry itself. The verifier fetches the receipt by hash from the RPC (it never trusts the
// relay's return value) and checks, deterministically:
//   1. the transaction succeeded and has enough confirmations (LINA_CUSTODY_CONFIRMATIONS, default 2);
//   2. a `Redeemed` log emitted by the LinaShareV2 address of this deployment;
//   3. redemptionId == keccak256("redemption:<id>") of this order;
//   4. the account is the profile's account in our DB and factory.isAccount(account) is true;
//   5. amount == quantity × 1e18;
//   6. navE6 == the app's redemption value, == the token's current NAV, and navUpdatedAt is fresh;
//   7. the token's `redemptions(id)` storage agrees with the event.
// The payout row (custody_payouts) is keyed by redemption id: releasing twice is a no-op.
import { parseEventLogs } from "viem";
import { accountRow, expectedNavE6, navMaxAgeSeconds } from "./account.mjs";
import { auditSafe } from "./audit.mjs";
import { ABI, SHARE, opKeyBytes, read, txUrl, v2 } from "./chain-v2.mjs";
import { database } from "./db.mjs";
import { waitForHead } from "./relayer.mjs";

export const confirmationsRequired = () => Math.max(1, Number(process.env.LINA_CUSTODY_CONFIRMATIONS ?? 2) || 2);
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

/** Reads the evidence for one redemption and returns { ok, pending, checks: [{ name, ok, detail }], evidence }. */
export async function verifyRedemptionEvidence({ sessionId, identityId, redemptionId, quantity, txHash }) {
  const { publicClient, factory, token } = v2();
  const checks = [];
  const check = (name, ok, detail = "") => { checks.push({ name, ok: Boolean(ok), detail }); return Boolean(ok); };
  const result = (extra = {}) => ({ ok: checks.every(item => item.ok) && !extra.pending, pending: false, checks, ...extra });

  if (!check("transação informada", /^0x[0-9a-fA-F]{64}$/.test(String(txHash ?? "")))) return result();
  const receipt = await publicClient.getTransactionReceipt({ hash: txHash }).catch(() => null);
  if (!check("transação encontrada no registro público", receipt)) return result({ pending: true, ok: false });
  if (!check("transação concluída", receipt.status === "success")) return result();
  const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
  const confirmations = latest >= receipt.blockNumber ? Number(latest - receipt.blockNumber + 1n) : 0;
  const enough = confirmations >= confirmationsRequired();

  const expectedId = opKeyBytes("redemption", redemptionId);
  const logs = parseEventLogs({ abi: ABI.token, eventName: "Redeemed", logs: receipt.logs, strict: false });
  const fromToken = logs.filter(log => same(log.address, token));
  check("evento de baixa emitido pelo contrato de cotas da Lina", fromToken.length > 0, token);
  const event = fromToken.find(log => same(log.args.redemptionId, expectedId));
  if (!check("baixa corresponde a este resgate", event, expectedId)) return result();
  const { account, amount, navE6, timestamp } = event.args;

  const row = await accountRow(sessionId, identityId);
  check("conta é a deste perfil", row && same(row.address, account), account);
  const eligible = await read(factory, ABI.factory, "isAccount", [account]).catch(() => false);
  check("conta criada pela fábrica da Lina", eligible === true);
  check("quantidade confere", amount === BigInt(quantity) * SHARE, `${amount}`);
  const [currentNav, navUpdatedAt] = await Promise.all([read(token, ABI.token, "navE6"), read(token, ABI.token, "navUpdatedAt")]);
  check("valor da cota confere com a Lina", navE6 === expectedNavE6(), `${navE6}`);
  check("valor da cota é o publicado agora", navE6 === currentNav, `${currentNav}`);
  check("valor da cota está atualizado", BigInt(timestamp) - navUpdatedAt <= BigInt(navMaxAgeSeconds()), `${navUpdatedAt}`);
  const stored = await read(token, ABI.token, "redemptions", [expectedId], receipt.blockNumber).catch(() => read(token, ABI.token, "redemptions", [expectedId]));
  check("registro do contrato confere com o evento", same(stored[0], account) && stored[1] === amount && stored[2] === navE6);
  check(`confirmações suficientes (${confirmations}/${confirmationsRequired()})`, enough);

  const evidence = {
    txHash, txUrl: txUrl(txHash), blockNumber: receipt.blockNumber.toString(), confirmations, account,
    amount: amount.toString(), navE6: navE6.toString(), valueBrlCents: Number((amount / SHARE) * navE6 / 10_000n), timestamp: timestamp.toString(),
  };
  const allButConfirmations = checks.slice(0, -1).every(item => item.ok);
  return { ok: allButConfirmations && enough, pending: allButConfirmations && !enough, checks, evidence };
}

/**
 * Verifies and, if everything matches, releases the payout once. Resolves to
 *   { ok: true, released, evidence } | { ok: false, pending, status, error, checks }.
 */
export async function verifyAndRelease({ sessionId, identityId, redemptionId, quantity, txHash }) {
  const sql = database();
  const [existing] = await sql`SELECT verification FROM custody_payouts WHERE redemption_id = ${redemptionId}::uuid`;
  if (existing) return { ok: true, released: false, evidence: JSON.parse(existing.verification).evidence };
  let verification = await verifyRedemptionEvidence({ sessionId, identityId, redemptionId, quantity, txHash });
  if (verification.pending && verification.evidence) {
    // Everything matches but the block is too fresh: wait (bounded) for the confirmations, then read again.
    await waitForHead(BigInt(verification.evidence.blockNumber) + BigInt(confirmationsRequired() - 1), 30_000);
    verification = await verifyRedemptionEvidence({ sessionId, identityId, redemptionId, quantity, txHash });
  }
  if (verification.pending) {
    return { ok: false, pending: true, status: 503, error: "Conferindo o registro público. O Pix é liberado em instantes; consulte novamente.", checks: verification.checks };
  }
  if (!verification.ok) {
    await auditSafe({ sessionId, identityId, subjectType: "redemption", subjectId: redemptionId, eventType: "redemption_rejected",
      data: { txHash, failed: verification.checks.filter(item => !item.ok).map(item => item.name) } });
    return { ok: false, pending: false, status: 409, error: "A conferência do registro público não confirmou esta baixa. O Pix não foi liberado.", checks: verification.checks };
  }
  const { evidence } = verification;
  const [inserted] = await sql`INSERT INTO custody_payouts (redemption_id, session_id, identity_id, redemption_key, account, tx_hash, block_number, amount_wei, nav_e6, value_brl_cents, verification)
    VALUES (${redemptionId}::uuid, ${sessionId}::uuid, ${identityId}, ${opKeyBytes("redemption", redemptionId)}, ${evidence.account}, ${txHash}, ${evidence.blockNumber}::bigint,
      ${evidence.amount}::numeric, ${evidence.navE6}::numeric, ${evidence.valueBrlCents}, ${JSON.stringify({ checks: verification.checks, evidence })})
    ON CONFLICT (redemption_id) DO NOTHING RETURNING redemption_id`;
  await auditSafe({ sessionId, identityId, subjectType: "redemption", subjectId: redemptionId, eventType: "redemption_verified",
    data: { ...evidence, checks: verification.checks.length }, dedupeKey: `custody-verified:${redemptionId}` });
  await auditSafe({ sessionId, identityId, subjectType: "redemption", subjectId: redemptionId, eventType: "payout_released",
    data: { valueBrlCents: evidence.valueBrlCents, txHash }, dedupeKey: `payout:${redemptionId}` });
  return { ok: true, released: Boolean(inserted), evidence };
}

/** Stored verification of a redemption (for the receipt: "Pagamento liberado após conferência do registro público"). */
export async function custodyStatus(redemptionId) {
  const [row] = await database()`SELECT tx_hash AS "txHash", released_at AS "releasedAt", verification FROM custody_payouts WHERE redemption_id = ${redemptionId}::uuid`;
  if (!row) return { released: false, label: "Aguardando conferência do registro público" };
  const { checks, evidence } = JSON.parse(row.verification);
  return { released: true, label: "Pagamento liberado após conferência do registro público", releasedAt: row.releasedAt, checks, evidence };
}
