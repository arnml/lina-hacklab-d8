// Guardian recovery on the LinaAccount (v2). Persistent and resumable (table lina_chain_recoveries):
//   waiting_device   → Luiza, on the "new device", creates a new passkey (or the server creates a new demo key)
//   waiting_guardian → the trusted person reviews a readable summary and approves with its key (startRecovery)
//   waiting_delay    → security window (account recoveryDelay); Luiza's current (old) key may cancel (cancelRecovery)
//   completed        → after readyAt anyone finalizes (finalizeRecovery): same address and balance, new key
//   cancelled | expired
import { randomBytes, randomUUID } from "node:crypto";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { createHash } from "node:crypto";
import { parseEventLogs } from "viem";
import { accountNonce, accountRow, authorizationRow, authorizeChainChallenge, guardianSignerOf, ownerSignerOf, storeChainChallenge } from "./account.mjs";
import { auditSafe } from "./audit.mjs";
import { ABI, SHARE, cancelChallenge, coseToQxQy, read, recoverChallenge, txUrl, v2 } from "./chain-v2.mjs";
import { database } from "./db.mjs";
import { getDemoPublicKey } from "./demo-signer.mjs";
import { passkeyMode } from "./passkey.mjs";
import { relay } from "./relayer.mjs";

const fail = (error, status = 409, code = "RECOVERY") => ({ ok: false, status, error, code });
const ACTIVE = ["waiting_device", "waiting_guardian", "waiting_delay"];
const COLUMNS = `id, session_id AS "sessionId", owner_identity AS "ownerIdentity", guardian_identity AS "guardianIdentity", account, device_label AS "deviceLabel",
  state, new_kind AS "newKind", new_label AS "newLabel", new_credential_id AS "newCredentialId", new_cose AS "newCose", new_transports AS "newTransports",
  new_qx AS "newQx", new_qy AS "newQy", register_challenge AS "registerChallenge", start_tx_hash AS "startTxHash", cancel_tx_hash AS "cancelTxHash",
  finalize_tx_hash AS "finalizeTxHash", ready_at AS "readyAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

const recoveryById = async (sessionId, id) => (await database().query(`SELECT ${COLUMNS} FROM lina_chain_recoveries WHERE id = $1::uuid AND session_id = $2::uuid`, [id, sessionId]))[0] ?? null;
const latestRecovery = async (sessionId, identityId) => (await database().query(
  `SELECT ${COLUMNS} FROM lina_chain_recoveries WHERE session_id = $1::uuid AND (owner_identity = $2 OR guardian_identity = $2) ORDER BY created_at DESC LIMIT 1`, [sessionId, identityId]))[0] ?? null;

async function names(sessionId) {
  const [row] = await database()`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  return { owner: row?.name ?? "Luiza Moya", guardian: "Pessoa de confiança" };
}

async function summaryFor(recovery) {
  const { owner } = await names(recovery.sessionId);
  const balance = await read(v2().token, ABI.token, "balanceOf", [recovery.account]).catch(() => null);
  const shares = balance === null ? "as cotas" : `${balance / SHARE} ${balance / SHARE === 1n ? "cota" : "cotas"}`;
  const delay = (await accountRow(recovery.sessionId, recovery.ownerIdentity))?.recoveryDelay ?? 120;
  return `${owner} pediu para voltar a acessar a conta Lina no aparelho "${recovery.deviceLabel}". Ao aprovar, a conta continua a mesma, com ${shares}, e só o aparelho novo poderá confirmar operações. Antes de valer há um prazo de segurança de ${Math.round(delay / 60) || 1} min, em que ${owner} pode cancelar pelo aparelho antigo.`;
}

/** Public view of a recovery for the UI (both sides). */
export async function recoveryView(recovery, viewerIdentity) {
  if (!recovery) return null;
  const expired = recovery.state === "waiting_guardian" && Date.now() - new Date(recovery.createdAt).getTime() > 24 * 3600 * 1000;
  return {
    id: recovery.id, state: expired ? "expired" : recovery.state, role: viewerIdentity === recovery.guardianIdentity ? "guardian" : "owner",
    deviceLabel: recovery.deviceLabel, account: recovery.account, newKeyKind: recovery.newKind,
    readyAt: recovery.readyAt, serverNow: Date.now(), summary: ["waiting_guardian", "waiting_delay"].includes(recovery.state) ? await summaryFor(recovery) : null,
    startTxUrl: txUrl(recovery.startTxHash), cancelTxUrl: txUrl(recovery.cancelTxHash), finalizeTxUrl: txUrl(recovery.finalizeTxHash),
  };
}

export async function recoveryStatus({ sessionId, identityId }) {
  return { recovery: await recoveryView(await latestRecovery(sessionId, identityId), identityId) };
}

/**
 * Step 1 (Luiza, new device). `demoKey: true` (or passkey mode off, or a ready-made demo session) makes the server
 * create the new key; otherwise the answer carries WebAuthn registration options for the new device.
 */
export async function beginRecovery({ sessionId, identityId, deviceLabel, demoKey, rp }) {
  const sql = database();
  if (identityId !== "luiza") return fail("Só a titular pode pedir a recuperação.", 403);
  const account = await accountRow(sessionId, identityId);
  if (account?.state !== "created") return fail("Esta carteira ainda não tem conta no registro público. Faça uma compra primeiro.", 409, "NO_ACCOUNT");
  const active = (await database().query(`SELECT ${COLUMNS} FROM lina_chain_recoveries WHERE session_id = $1::uuid AND owner_identity = $2 AND state = ANY($3) ORDER BY created_at DESC LIMIT 1`, [sessionId, identityId, ACTIVE]))[0];
  let recovery = active;
  if (!recovery) {
    const id = randomUUID();
    await sql`INSERT INTO lina_chain_recoveries (id, session_id, owner_identity, guardian_identity, account, device_label, state)
      VALUES (${id}::uuid, ${sessionId}::uuid, ${identityId}, ${account.guardianIdentity ?? "guardian"}, ${account.address}, ${String(deviceLabel || "Aparelho novo").slice(0, 60)}, 'waiting_device')
      ON CONFLICT DO NOTHING`;
    recovery = await recoveryById(sessionId, id) ?? (await database().query(`SELECT ${COLUMNS} FROM lina_chain_recoveries WHERE session_id = $1::uuid AND owner_identity = $2 AND state = ANY($3) ORDER BY created_at DESC LIMIT 1`, [sessionId, identityId, ACTIVE]))[0];
    await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recovery.id, eventType: "recovery_requested", data: { deviceLabel: recovery.deviceLabel, account: account.address }, dedupeKey: `recovery-requested:${recovery.id}` });
  }
  if (recovery.state !== "waiting_device") return { ok: true, recoveryId: recovery.id, kind: "done", recovery: await recoveryView(recovery, identityId) };

  const [session] = await sql`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  if (demoKey || passkeyMode() === "off" || !session?.name) {
    const label = `${sessionId}:${identityId}:recovery:${recovery.id}`;
    const key = getDemoPublicKey({ profileKey: label });
    await sql`UPDATE lina_chain_recoveries SET state = 'waiting_guardian', new_kind = 'demo', new_label = ${label}, new_credential_id = ${key.credentialId},
        new_cose = ${key.cose}, new_qx = ${key.x}, new_qy = ${key.y}, updated_at = now()
      WHERE id = ${recovery.id}::uuid AND state = 'waiting_device'`;
    await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recovery.id, eventType: "recovery_device_registered", data: { keyKind: "demo" }, dedupeKey: `recovery-device:${recovery.id}` });
    return { ok: true, recoveryId: recovery.id, kind: "done", recovery: await recoveryView(await recoveryById(sessionId, recovery.id), identityId) };
  }
  const challenge = randomBytes(32);
  await sql`UPDATE lina_chain_recoveries SET register_challenge = ${isoBase64URL.fromBuffer(challenge)}, updated_at = now() WHERE id = ${recovery.id}::uuid`;
  const options = await generateRegistrationOptions({
    rpName: "Lina", rpID: rp.rpID, userName: session.name,
    userID: new Uint8Array(createHash("sha256").update(`lina:passkey:${sessionId}:${identityId}`).digest()),
    challenge, attestationType: "none", authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  return { ok: true, recoveryId: recovery.id, kind: "register", options };
}

/** Step 1b: the new device's attestation. Stores the new public key; the old one keeps working until finalize. */
export async function registerRecoveryDevice({ sessionId, identityId, recoveryId, response, rp }) {
  const sql = database();
  const recovery = await recoveryById(sessionId, recoveryId);
  if (!recovery || recovery.ownerIdentity !== identityId) return fail("Pedido de recuperação indisponível.", 404);
  if (recovery.state !== "waiting_device") return { ok: true, recovery: await recoveryView(recovery, identityId) };
  let verification;
  try {
    verification = await verifyRegistrationResponse({ response, expectedChallenge: recovery.registerChallenge, expectedOrigin: rp.origins, expectedRPID: rp.rpID, requireUserVerification: true });
  } catch {
    return fail("Não foi possível cadastrar o aparelho novo. Tente de novo.", 401, "PASSKEY_REQUIRED");
  }
  if (!verification.verified) return fail("Não foi possível cadastrar o aparelho novo. Tente de novo.", 401, "PASSKEY_REQUIRED");
  const { credential } = verification.registrationInfo;
  const { qx, qy } = coseToQxQy(credential.publicKey);
  await sql`UPDATE lina_chain_recoveries SET state = 'waiting_guardian', new_kind = 'passkey', new_credential_id = ${credential.id},
      new_cose = ${isoBase64URL.fromBuffer(credential.publicKey)}, new_transports = ${credential.transports ? JSON.stringify(credential.transports) : null},
      new_qx = ${qx}, new_qy = ${qy}, updated_at = now()
    WHERE id = ${recoveryId}::uuid AND state = 'waiting_device'`;
  await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recoveryId, eventType: "recovery_device_registered", data: { keyKind: "passkey" }, dedupeKey: `recovery-device:${recoveryId}` });
  return { ok: true, recovery: await recoveryView(await recoveryById(sessionId, recoveryId), identityId) };
}

/**
 * Builds the challenge to sign: step "approve" (trusted person, recover challenge over the new key) or
 * "cancel" (Luiza's current key, cancel challenge). Returns { kind: "sign", options } or { kind: "demo", proof }, plus summary.
 */
export async function recoveryChallenge({ sessionId, identityId, recoveryId, step, rp }) {
  const recovery = await recoveryById(sessionId, recoveryId);
  if (!recovery) return fail("Pedido de recuperação indisponível.", 404);
  const account = await accountRow(sessionId, recovery.ownerIdentity);
  const nonce = await accountNonce(account.address);
  if (step === "approve") {
    if (identityId !== recovery.guardianIdentity) return fail("Aprovação disponível só para a pessoa de confiança.", 403);
    if (recovery.state !== "waiting_guardian") return fail("Este pedido não está aguardando aprovação.");
    const challenge = recoverChallenge({ account: account.address, nonce, newQx: recovery.newQx, newQy: recovery.newQy });
    return { ok: true, ...await storeChainChallenge({ sessionId, identityId, rp, opKey: `recovery-start:${recoveryId}`, kind: "recover", challenge,
      signer: guardianSignerOf(account), context: { account: account.address, nonce: nonce.toString() }, summary: await summaryFor(recovery) }) };
  }
  if (step === "cancel") {
    if (identityId !== recovery.ownerIdentity) return fail("Só a titular pode cancelar.", 403);
    if (recovery.state !== "waiting_delay") return fail("Esta recuperação não pode mais ser cancelada.");
    const [pendingQx, pendingQy] = await Promise.all([read(account.address, ABI.account, "pendingQx"), read(account.address, ABI.account, "pendingQy")]);
    const challenge = cancelChallenge({ account: account.address, nonce, pendingQx, pendingQy });
    const { owner } = await names(sessionId);
    return { ok: true, ...await storeChainChallenge({ sessionId, identityId, rp, opKey: `recovery-cancel:${recoveryId}`, kind: "cancel", challenge,
      signer: ownerSignerOf(account), context: { account: account.address, nonce: nonce.toString() },
      summary: `Cancelar a recuperação pedida no aparelho "${recovery.deviceLabel}". A conta de ${owner} continua só com este aparelho.` }) };
  }
  return fail("Etapa inválida.", 400);
}

/** Step 2: trusted person approves with its key → startRecovery relayed (sponsored). */
export async function approveRecovery({ sessionId, identityId, recoveryId, proof, rp }) {
  const sql = database();
  const recovery = await recoveryById(sessionId, recoveryId);
  if (!recovery) return fail("Pedido de recuperação indisponível.", 404);
  if (identityId !== recovery.guardianIdentity) return fail("Aprovação disponível só para a pessoa de confiança.", 403);
  if (recovery.state === "waiting_delay" || recovery.state === "completed") return { ok: true, recovery: await recoveryView(recovery, identityId) };
  if (recovery.state !== "waiting_guardian") return fail("Este pedido não está aguardando aprovação.");
  const opKey = `recovery-start:${recoveryId}`;
  const authorized = await authorizeChainChallenge({ sessionId, identityId, opKey, proof, rp });
  if (!authorized.ok) return authorized;
  const authorization = await authorizationRow(opKey);
  const receipt = await relay({
    opKey, sessionId, identityId, operation: "startRecovery", category: "user", account: recovery.account,
    request: { address: recovery.account, abi: ABI.account, functionName: "startRecovery", args: [recovery.newQx, recovery.newQy, authorization.auth] },
  });
  const [started] = parseEventLogs({ abi: ABI.account, eventName: "RecoveryStarted", logs: receipt.logs.filter(log => log.address.toLowerCase() === recovery.account.toLowerCase()) });
  const readyAt = started ? Number(started.args.readyAt) : Math.floor(Date.now() / 1000) + 120;
  await sql`UPDATE lina_chain_recoveries SET state = 'waiting_delay', start_tx_hash = ${receipt.transactionHash}, ready_at = to_timestamp(${readyAt}), updated_at = now()
    WHERE id = ${recoveryId}::uuid AND state = 'waiting_guardian'`;
  await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recoveryId, eventType: "recovery_approved",
    data: { txHash: receipt.transactionHash, txUrl: txUrl(receipt.transactionHash), readyAt }, dedupeKey: `recovery-approved:${recoveryId}` });
  return { ok: true, recovery: await recoveryView(await recoveryById(sessionId, recoveryId), identityId) };
}

/** During the window, Luiza's current (old) key cancels → cancelRecovery relayed. */
export async function cancelChainRecovery({ sessionId, identityId, recoveryId, proof, rp }) {
  const sql = database();
  const recovery = await recoveryById(sessionId, recoveryId);
  if (!recovery) return fail("Pedido de recuperação indisponível.", 404);
  if (identityId !== recovery.ownerIdentity) return fail("Só a titular pode cancelar.", 403);
  if (recovery.state === "cancelled") return { ok: true, recovery: await recoveryView(recovery, identityId) };
  if (recovery.state === "waiting_device" || recovery.state === "waiting_guardian") {
    await sql`UPDATE lina_chain_recoveries SET state = 'cancelled', updated_at = now() WHERE id = ${recoveryId}::uuid AND state IN ('waiting_device', 'waiting_guardian')`;
    await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recoveryId, eventType: "recovery_cancelled", data: { before: "approval" }, dedupeKey: `recovery-cancelled:${recoveryId}` });
    return { ok: true, recovery: await recoveryView(await recoveryById(sessionId, recoveryId), identityId) };
  }
  if (recovery.state !== "waiting_delay") return fail("Esta recuperação não pode mais ser cancelada.");
  const opKey = `recovery-cancel:${recoveryId}`;
  const authorized = await authorizeChainChallenge({ sessionId, identityId, opKey, proof, rp });
  if (!authorized.ok) return authorized;
  const authorization = await authorizationRow(opKey);
  const receipt = await relay({
    opKey, sessionId, identityId, operation: "cancelRecovery", category: "user", account: recovery.account,
    request: { address: recovery.account, abi: ABI.account, functionName: "cancelRecovery", args: [authorization.auth] },
  });
  await sql`UPDATE lina_chain_recoveries SET state = 'cancelled', cancel_tx_hash = ${receipt.transactionHash}, updated_at = now() WHERE id = ${recoveryId}::uuid AND state = 'waiting_delay'`;
  await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recoveryId, eventType: "recovery_cancelled",
    data: { txHash: receipt.transactionHash, txUrl: txUrl(receipt.transactionHash) }, dedupeKey: `recovery-cancelled:${recoveryId}` });
  return { ok: true, recovery: await recoveryView(await recoveryById(sessionId, recoveryId), identityId) };
}

/** After readyAt: finalizeRecovery relayed; the account row and the profile's credential switch to the new key. */
export async function finalizeChainRecovery({ sessionId, identityId, recoveryId }) {
  const sql = database();
  const recovery = await recoveryById(sessionId, recoveryId);
  if (!recovery) return fail("Pedido de recuperação indisponível.", 404);
  if (recovery.state === "completed") return { ok: true, recovery: await recoveryView(recovery, identityId) };
  if (recovery.state !== "waiting_delay") return fail("Esta recuperação não está no prazo de segurança.");
  const { publicClient } = v2();
  const block = await publicClient.getBlock();
  const readyAt = BigInt(Math.floor(new Date(recovery.readyAt).getTime() / 1000));
  if (block.timestamp < readyAt) {
    return { ok: false, status: 409, code: "RECOVERY_NOT_READY", error: "O prazo de segurança ainda não terminou.", secondsLeft: Number(readyAt - block.timestamp) };
  }
  const receipt = await relay({
    opKey: `recovery-finalize:${recoveryId}`, sessionId, identityId, operation: "finalizeRecovery", category: "user", account: recovery.account,
    request: { address: recovery.account, abi: ABI.account, functionName: "finalizeRecovery", args: [] },
  });
  await sql.transaction([
    sql`UPDATE lina_chain_recoveries SET state = 'completed', finalize_tx_hash = ${receipt.transactionHash}, updated_at = now() WHERE id = ${recoveryId}::uuid AND state = 'waiting_delay'`,
    sql`UPDATE lina_chain_accounts SET owner_kind = ${recovery.newKind}, owner_label = ${recovery.newLabel}, owner_credential_id = ${recovery.newCredentialId},
        owner_cose = ${recovery.newCose}, owner_qx = ${recovery.newQx}, owner_qy = ${recovery.newQy}, updated_at = now()
      WHERE session_id = ${sessionId}::uuid AND identity_id = ${recovery.ownerIdentity}`,
    sql`UPDATE lina_demo_passkeys SET revoked_at = now() WHERE session_id = ${sessionId}::uuid AND identity_id = ${recovery.ownerIdentity} AND revoked_at IS NULL`,
    sql`INSERT INTO lina_demo_passkeys (credential_id, session_id, identity_id, public_key, counter, transports, demo_profile_key)
      VALUES (${recovery.newCredentialId}, ${sessionId}::uuid, ${recovery.ownerIdentity}, ${recovery.newCose}, 0, ${recovery.newTransports}, ${recovery.newLabel})
      ON CONFLICT (credential_id) DO UPDATE SET revoked_at = NULL`,
  ]);
  await auditSafe({ sessionId, identityId, subjectType: "recovery", subjectId: recoveryId, eventType: "recovery_completed",
    data: { txHash: receipt.transactionHash, txUrl: txUrl(receipt.transactionHash), account: recovery.account }, dedupeKey: `recovery-completed:${recoveryId}` });
  return { ok: true, recovery: await recoveryView(await recoveryById(sessionId, recoveryId), identityId) };
}
