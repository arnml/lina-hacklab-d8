// API actions of the "Difícil" level (contracts v2). route.js forwards unknown actions here; each handler
// resolves to { status, body } or null (not ours). Inputs/outputs are documented next to each action.
import { accountNonce, accountRow, authorizeChainChallenge, issueOperationChallenge, redeemOpKey, transferOpKey } from "./account.mjs";
import { auditTrail, verifyAuditChain } from "./audit.mjs";
import { addressUrl, chainV2Enabled, recoveryDelaySeconds, safeDetail } from "./chain-v2.mjs";
import { custodyStatus, verifyRedemptionEvidence } from "./custody.mjs";
import { database } from "./db.mjs";
import { passkeyMode } from "./passkey.mjs";
import { approveRecovery, beginRecovery, cancelChainRecovery, finalizeChainRecovery, recoveryChallenge, recoveryStatus, registerRecoveryDevice } from "./recovery.mjs";
import { gasLedger } from "./relayer.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ok = body => ({ status: 200, body });
const err = (status, error, code) => ({ status, body: { error, ...(code ? { code } : {}) } });
const fromResult = result => (result.ok ? ok(result) : err(result.status ?? 409, result.error, result.code));

export const CHAIN_TARGETS = new Set(["transfer", "redeem"]);

async function recipientName(sessionId, identityId) {
  if (identityId === "guardian") return "a pessoa de confiança";
  const [row] = await database()`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  return row?.name ?? "Luiza Moya";
}

/**
 * passkeyChallenge / demoSign for a transfer or redemption in v2: the challenge IS the LinaAccount execute challenge.
 * Output: { kind: "sign", challengeId, options, summary, onChain: true } (device passkey) or
 *         { kind: "demo", challengeId, proof, summary, onChain: true } (server-held demo key, already signed).
 */
export async function chainOperationChallenge({ sessionId, identityId, rp, target }) {
  if (!UUID.test(String(target.id ?? ""))) return err(400, "Operação inválida.");
  if (target.action === "transfer" && (!["luiza", "guardian"].includes(target.toIdentity) || target.toIdentity === identityId)) return err(400, "Escolha a outra conta de demonstração.");
  try {
    const result = await issueOperationChallenge({ sessionId, identityId, rp, target: { ...target, quantity: Number(target.quantity) }, recipientName: await recipientName(sessionId, target.toIdentity) });
    return result.ok === false ? err(result.status, result.error, result.code) : ok(result);
  } catch (error) {
    console.error("Lina chain challenge failed", { code: error?.code, detail: safeDetail(error) });
    return err(error?.status ?? 503, error?.status ? error.message : "Não foi possível preparar a confirmação no registro público. Tente de novo.", error?.code);
  }
}

/** Verifies the passkey proof for a transfer/redemption against its on-chain challenge and stores the authorization. */
export async function authorizeChainOperation({ sessionId, identityId, rp, action, id, quantity, toIdentity, proof }) {
  const opKey = action === "transfer" ? transferOpKey(id) : redeemOpKey(id);
  let effectiveProof = proof;
  if (!proof?.challengeId && passkeyMode() === "off" && (await accountRow(sessionId, identityId))?.state !== "created") {
    return { ok: false, status: 409, error: "Você não tem cotas suficientes para essa operação.", code: "NO_SHARES" };
  }
  if (!effectiveProof?.challengeId && passkeyMode() === "off") {
    // Passkeys off: the profile's key is server-held, so the server prepares and signs the execute challenge itself.
    const issued = await chainOperationChallenge({ sessionId, identityId, rp, target: { action, id, quantity, toIdentity } });
    if (issued.status !== 200) return { ok: false, status: issued.status, error: issued.body.error, code: issued.body.code };
    effectiveProof = issued.body.proof ?? { challengeId: issued.body.challengeId };
  }
  return authorizeChainChallenge({ sessionId, identityId, opKey, proof: effectiveProof, rp, repeatable: true });
}

/** New actions. `identityId` is the acting profile (profileId or the session's). */
export async function handleDificilAction({ action, body, sessionId, identityId, rp }) {
  const v2 = chainV2Enabled();
  const needsChain = () => (v2 ? null : err(503, "Disponível só com o registro público ativo (LINA_CHAIN_MODE=sepolia).", "CHAIN_OFF"));
  try {
    switch (action) {
      // → { chainVersion, account: { address, url, ownerKey, guardianKey, recoveryDelaySeconds, nonce } | null, sponsorship, recovery }
      case "dificilStatus": {
        if (!v2) return ok({ chainVersion: null, account: null });
        const row = await accountRow(sessionId, identityId);
        const nonce = row?.state === "created" ? (await accountNonce(row.address).catch(() => null))?.toString() ?? null : null;
        return ok({
          chainVersion: "v2",
          account: row ? { address: row.address, url: addressUrl(row.address), created: row.state === "created", ownerKey: row.ownerKind, guardianKey: row.guardianKind, recoveryDelaySeconds: row.recoveryDelay, nonce } : null,
          defaultRecoveryDelaySeconds: recoveryDelaySeconds(),
          sponsorship: await gasLedger(sessionId, identityId),
          ...(await recoveryStatus({ sessionId, identityId })),
        });
      }
      // → { title, rows: [{ operation, txHash, txUrl, gasUsed, costWei, costBrl, createdAt }], totals, policy }
      case "gasLedger":
        return ok(await gasLedger(sessionId, body.allProfiles ? null : identityId));
      // { subjectId? } → { events: [{ at, type, label, subjectType, subjectId, data, hash, prevHash }], integrity: { valid, checked, brokenAt } }
      case "auditTrail": {
        const subjectId = typeof body.subjectId === "string" && body.subjectId.length <= 80 ? body.subjectId : null;
        return ok({ events: await auditTrail({ sessionId, subjectId }), integrity: await verifyAuditChain() });
      }
      // { redemptionId } → { released, label, checks?, evidence? }
      case "custodyStatus":
        if (!UUID.test(String(body.redemptionId))) return err(400, "Resgate inválido.");
        return ok(await custodyStatus(body.redemptionId));
      // { redemptionId, txHash? } → { ok, pending, checks, evidence } — read-only check, never releases a payout.
      case "custodyVerify": {
        if (needsChain()) return needsChain();
        if (!UUID.test(String(body.redemptionId))) return err(400, "Resgate inválido.");
        const [redemption] = await database()`SELECT quantity, burn_tx_hash AS "hash" FROM lina_demo_redemptions
          WHERE id = ${body.redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
        if (!redemption) return err(404, "Resgate indisponível.");
        return ok(await verifyRedemptionEvidence({ sessionId, identityId, redemptionId: body.redemptionId, quantity: redemption.quantity, txHash: body.txHash ?? redemption.hash }));
      }
      // → { recovery: { id, state, role, deviceLabel, summary, readyAt, serverNow, startTxUrl, cancelTxUrl, finalizeTxUrl } | null }
      case "recoveryStatus":
        return ok(await recoveryStatus({ sessionId, identityId }));
      // (Luiza, new device) { deviceLabel?, demoKey? } → { recoveryId, kind: "register", options } | { recoveryId, kind: "done", recovery }
      case "recoveryBegin":
        if (needsChain()) return needsChain();
        return fromResult(await beginRecovery({ sessionId, identityId, deviceLabel: body.deviceLabel, demoKey: Boolean(body.demoKey), rp }));
      // { recoveryId, passkey: { response: RegistrationResponseJSON } } → { recovery }
      case "recoveryRegisterDevice":
        if (!UUID.test(String(body.recoveryId))) return err(400, "Pedido inválido.");
        return fromResult(await registerRecoveryDevice({ sessionId, identityId, recoveryId: body.recoveryId, response: body.passkey?.response, rp }));
      // { recoveryId, step: "approve" (guardian) | "cancel" (owner) } → { kind: "sign", challengeId, options, summary } | { kind: "demo", proof, summary }
      case "recoveryChallenge":
        if (!UUID.test(String(body.recoveryId))) return err(400, "Pedido inválido.");
        return fromResult(await recoveryChallenge({ sessionId, identityId, recoveryId: body.recoveryId, step: body.step, rp }));
      // (guardian) { recoveryId, passkey: { challengeId, response } } → { recovery } (state waiting_delay, readyAt)
      case "recoveryApprove":
        if (!UUID.test(String(body.recoveryId))) return err(400, "Pedido inválido.");
        return fromResult(await approveRecovery({ sessionId, identityId, recoveryId: body.recoveryId, proof: body.passkey, rp }));
      // (owner, old key) { recoveryId, passkey } → { recovery } (state cancelled)
      case "recoveryCancel":
        if (!UUID.test(String(body.recoveryId))) return err(400, "Pedido inválido.");
        return fromResult(await cancelChainRecovery({ sessionId, identityId, recoveryId: body.recoveryId, proof: body.passkey, rp }));
      // { recoveryId } → { recovery } (state completed) | 409 { code: "RECOVERY_NOT_READY", secondsLeft }
      case "recoveryFinalize": {
        if (!UUID.test(String(body.recoveryId))) return err(400, "Pedido inválido.");
        const result = await finalizeChainRecovery({ sessionId, identityId, recoveryId: body.recoveryId });
        return result.ok ? ok(result) : { status: result.status, body: { error: result.error, code: result.code, secondsLeft: result.secondsLeft } };
      }
      default:
        return null;
    }
  } catch (error) {
    console.error("Lina dificil action failed", { action, code: error?.code, detail: safeDetail(error) });
    return err(error?.status ?? 503, error?.status ? error.message : "Não foi possível concluir agora. Tente de novo.", error?.code);
  }
}
