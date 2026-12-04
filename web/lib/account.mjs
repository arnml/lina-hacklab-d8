// LinaAccount per profile (v2): creation through the factory, passkey keys, on-chain challenges signed by the
// owner's passkey (or the demo profile's server-held key) and the relayed execute() for transfers/redemptions.
//
// Key of a profile (owner of its own account, and guardian of Luiza's account for the trusted person):
//   - "passkey": the profile's latest registered WebAuthn credential (browser or Android). The device signs.
//   - "demo":    ready-made demo session: the server-held demo key of lib/demo-signer.mjs (`${sessionId}:${identityId}`).
//   - "server":  a named wallet whose profile has no passkey yet (e.g. the trusted person in a created wallet):
//                a demo key held by the server (`${sessionId}:${identityId}:server`). Documented as a demo concession.
// The CREATE2 salt binds the keys, so an account's keys are fixed at creation (until a guardian recovery rotates the owner).
import { randomUUID } from "node:crypto";
import { generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { encodeFunctionData, keccak256, parseEventLogs, stringToHex, toBytes } from "viem";
import { auditSafe } from "./audit.mjs";
import { ABI, SHARE, authFromJson, authToJson, chainError, coseToQxQy, executeChallenge, opKeyBytes, orderKeyBytes, read, recoveryDelaySeconds, toWebAuthnAuth, txUrl, v2 } from "./chain-v2.mjs";
import { database } from "./db.mjs";
import { demoCredentialId, getDemoPublicKey, signDemoAssertion } from "./demo-signer.mjs";
import { SHARE_REDEMPTION_VALUE_BRL } from "./orders.mjs";
import { inFlightForAccount, lastBlockForAccount, relay, waitForHead } from "./relayer.mjs";

const CHALLENGE_TTL_SECONDS = 180;
const REPLAY_WINDOW_SECONDS = 600;
const NAV_E6 = BigInt(Math.round(SHARE_REDEMPTION_VALUE_BRL * 1e6));

export const navMaxAgeSeconds = () => Number(process.env.LINA_NAV_MAX_AGE_SECONDS ?? 7 * 86400) || 7 * 86400;
export const expectedNavE6 = () => NAV_E6;

const fail = (error, status = 401, code = "PASSKEY_REQUIRED") => ({ ok: false, status, error, code });

async function isDemoSession(sql, sessionId) {
  const [row] = await sql`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  return Boolean(row) && !row.name;
}

const serverSigner = (kind, label) => {
  const key = getDemoPublicKey({ profileKey: label });
  return { kind, label, credentialId: key.credentialId, cose: key.cose, qx: key.x, qy: key.y };
};

/** The signing key of a profile right now (see header). */
export async function profileSigner(sessionId, identityId) {
  const sql = database();
  const [credential] = await sql`SELECT credential_id AS "id", public_key AS "publicKey", transports, demo_profile_key AS "demoProfileKey"
    FROM lina_demo_passkeys WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND revoked_at IS NULL
    ORDER BY created_at DESC LIMIT 1`;
  const demoLabel = credential?.demoProfileKey ?? `${sessionId}:${identityId}`;
  if (credential && credential.id === demoCredentialId(demoLabel)) return serverSigner("demo", demoLabel);
  if (credential) {
    const { qx, qy } = coseToQxQy(isoBase64URL.toBuffer(credential.publicKey));
    return { kind: "passkey", label: null, credentialId: credential.id, cose: credential.publicKey, transports: credential.transports, qx, qy };
  }
  if (await isDemoSession(sql, sessionId)) return serverSigner("demo", `${sessionId}:${identityId}`);
  return serverSigner("server", `${sessionId}:${identityId}:server`);
}

const ACCOUNT_COLUMNS = `session_id AS "sessionId", identity_id AS "identityId", address, user_salt AS "userSalt", state,
  owner_kind AS "ownerKind", owner_label AS "ownerLabel", owner_credential_id AS "ownerCredentialId", owner_cose AS "ownerCose", owner_qx AS "ownerQx", owner_qy AS "ownerQy",
  guardian_identity AS "guardianIdentity", guardian_kind AS "guardianKind", guardian_label AS "guardianLabel", guardian_credential_id AS "guardianCredentialId",
  guardian_cose AS "guardianCose", guardian_qx AS "guardianQx", guardian_qy AS "guardianQy", recovery_delay AS "recoveryDelay", create_tx_hash AS "createTxHash"`;

export async function accountRow(sessionId, identityId) {
  const rows = await database().query(`SELECT ${ACCOUNT_COLUMNS} FROM lina_chain_accounts WHERE session_id = $1::uuid AND identity_id = $2`, [sessionId, identityId]);
  return rows[0] ?? null;
}

/** Address of a profile's account (DB only, no RPC), or null before creation. */
export async function accountAddressOf(sessionId, identityId) {
  return (await accountRow(sessionId, identityId))?.address ?? null;
}

export const ownerSignerOf = row => ({ kind: row.ownerKind, label: row.ownerLabel, credentialId: row.ownerCredentialId, cose: row.ownerCose, qx: row.ownerQx, qy: row.ownerQy });
export const guardianSignerOf = row => ({ kind: row.guardianKind, label: row.guardianLabel, credentialId: row.guardianCredentialId, cose: row.guardianCose, qx: row.guardianQx, qy: row.guardianQy });

/** Creates (once) the profile's LinaAccount through the factory and resolves to its row. Idempotent and resumable. */
export async function ensureAccount(sessionId, identityId) {
  const sql = database();
  let row = await accountRow(sessionId, identityId);
  if (row?.state === "created") return row;
  if (!row) {
    const owner = await profileSigner(sessionId, identityId);
    const guardianIdentity = identityId === "luiza" ? "guardian" : null;
    let guardian = guardianIdentity ? await profileSigner(sessionId, guardianIdentity) : serverSigner("server", `${sessionId}:${identityId}:guardian`);
    if (guardian.qx === owner.qx && guardian.qy === owner.qy) guardian = serverSigner("server", `${sessionId}:${identityId}:guardian`);
    const userSalt = keccak256(stringToHex(`lina:account:${sessionId}:${identityId}`));
    const delay = recoveryDelaySeconds();
    const { factory } = v2();
    const address = await read(factory, ABI.factory, "predictAddress", [userSalt, owner.qx, owner.qy, guardian.qx, guardian.qy, BigInt(delay)]);
    await sql`INSERT INTO lina_chain_accounts (session_id, identity_id, address, user_salt, state, owner_kind, owner_label, owner_credential_id, owner_cose, owner_qx, owner_qy,
        guardian_identity, guardian_kind, guardian_label, guardian_credential_id, guardian_cose, guardian_qx, guardian_qy, recovery_delay)
      VALUES (${sessionId}::uuid, ${identityId}, ${address}, ${userSalt}, 'pending', ${owner.kind}, ${owner.label}, ${owner.credentialId}, ${owner.cose}, ${owner.qx}, ${owner.qy},
        ${guardianIdentity}, ${guardian.kind}, ${guardian.label}, ${guardian.credentialId}, ${guardian.cose}, ${guardian.qx}, ${guardian.qy}, ${delay})
      ON CONFLICT (session_id, identity_id) DO NOTHING`;
    row = await accountRow(sessionId, identityId);
  }
  const { factory } = v2();
  const args = [row.userSalt, row.ownerQx, row.ownerQy, row.guardianQx, row.guardianQy, BigInt(row.recoveryDelay)];
  // An account rotated by recovery keeps its address: the original keys are only in the CREATE2 salt.
  const receipt = await relay({
    opKey: `account:${row.address.toLowerCase()}`, sessionId, identityId, operation: "createAccount", category: "issuer", account: row.address,
    request: { address: factory, abi: ABI.factory, functionName: "createAccount", args },
    isDone: () => read(factory, ABI.factory, "isAccount", [row.address]),
  });
  const hash = receipt?.transactionHash ?? null;
  await sql`UPDATE lina_chain_accounts SET state = 'created', create_tx_hash = coalesce(create_tx_hash, ${hash}), updated_at = now()
    WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  await auditSafe({ sessionId, identityId, subjectType: "account", subjectId: row.address, eventType: "account_created",
    data: { account: row.address, txHash: hash, ownerKey: row.ownerKind, guardianKey: row.guardianKind, recoveryDelay: row.recoveryDelay }, dedupeKey: `account:${row.address}` });
  return accountRow(sessionId, identityId);
}

/** Account nonce read after the RPC head has reached our last transaction for the account. */
export async function accountNonce(address) {
  const last = await lastBlockForAccount(address);
  if (last) await waitForHead(last);
  return read(address, ABI.account, "nonce");
}

// ------------------------------------------------------------------ challenges

/**
 * Stores a 32-byte on-chain challenge bound to `opKey`, a readable summary and the signer, and returns what
 * the client needs: { kind: "sign", options } for a device passkey, or { kind: "demo", proof } already signed by
 * the server-held key. `options.challenge` is base64url(challenge) as docs/CONTRATOS.md requires.
 */
export async function storeChainChallenge({ sessionId, identityId, rp, opKey, kind, challenge, signer, context, summary }) {
  const sql = database();
  const id = randomUUID();
  await sql`INSERT INTO lina_chain_challenges (id, session_id, identity_id, op_key, kind, challenge, signer, context, summary, expires_at)
    VALUES (${id}::uuid, ${sessionId}::uuid, ${identityId}, ${opKey}, ${kind}, ${challenge}, ${JSON.stringify(signer)}, ${JSON.stringify(context)}, ${summary},
      now() + (${CHALLENGE_TTL_SECONDS} * interval '1 second'))`;
  const base = { challengeId: id, summary, onChain: true, challenge, opKey, signerKind: signer.kind };
  if (signer.kind === "passkey") {
    const options = await generateAuthenticationOptions({
      rpID: rp.rpID, challenge: toBytes(challenge), userVerification: "required",
      allowCredentials: [{ id: signer.credentialId, transports: signer.transports ? JSON.parse(signer.transports) : undefined }],
    });
    return { kind: "sign", ...base, options };
  }
  return { kind: "demo", ...base, proof: { challengeId: id, response: serverAssertion(signer, challenge, rp) } };
}

function serverAssertion(signer, challenge, rp) {
  return signDemoAssertion({ profileKey: signer.label, challenge: isoBase64URL.fromBuffer(toBytes(challenge)), origin: rp.origins[0], rpId: rp.rpID }).response;
}

/**
 * Checks a proof against a stored chain challenge (same checks as any passkey: challenge, origin, RP, UV, key)
 * and records the WebAuthnAuth for the relayer. A retried request with the same signature is accepted.
 */
export async function authorizeChainChallenge({ sessionId, identityId, opKey, proof, rp, repeatable = true }) {
  const sql = database();
  if (!proof?.challengeId) return fail("Confirme com a digital ou o PIN do aparelho para continuar.");
  const [challenge] = await sql`SELECT id, op_key AS "opKey", kind, challenge, signer, context, used_at AS "usedAt", signature_hash AS "signatureHash",
      expires_at < now() AS expired, created_at < now() - (${REPLAY_WINDOW_SECONDS} * interval '1 second') AS stale
    FROM lina_chain_challenges WHERE id = ${proof.challengeId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!challenge) return fail("A confirmação expirou. Tente de novo.");
  if (challenge.opKey !== opKey) return fail("A confirmação não corresponde a esta operação.");
  const signer = JSON.parse(challenge.signer);
  let response = proof.response;
  if (!response?.response && signer.kind !== "passkey") response = serverAssertion(signer, challenge.challenge, rp);
  if (!response?.response?.signature) return fail("Confirme com a digital ou o PIN do aparelho para continuar.");
  const signatureHash = keccak256(stringToHex(String(response.response.signature)));
  if (challenge.usedAt) {
    if (repeatable && !challenge.stale && (challenge.signatureHash === signatureHash || signer.kind !== "passkey")) return { ok: true, repeated: true };
    return fail("A confirmação já foi usada. Tente de novo.");
  }
  if (challenge.expired) return fail("A confirmação expirou. Tente de novo.");
  if (signer.kind === "passkey" && response.id !== signer.credentialId) return fail("Aparelho não reconhecido para esta conta.");
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response, expectedChallenge: isoBase64URL.fromBuffer(toBytes(challenge.challenge)), expectedOrigin: rp.origins, expectedRPID: rp.rpID,
      requireUserVerification: true, credential: { id: response.id, publicKey: isoBase64URL.toBuffer(signer.cose), counter: 0 },
    });
  } catch {
    return fail("Não foi possível confirmar com o aparelho. Tente de novo.");
  }
  if (!verification.verified) return fail("Não foi possível confirmar com o aparelho. Tente de novo.");
  const [claimed] = await sql`UPDATE lina_chain_challenges SET used_at = now(), signature_hash = ${signatureHash}
    WHERE id = ${challenge.id}::uuid AND used_at IS NULL RETURNING id`;
  if (!claimed) {
    // A concurrent copy of the same signed request claimed it first: same signature → same operation.
    const [winner] = await sql`SELECT signature_hash AS "signatureHash" FROM lina_chain_challenges WHERE id = ${challenge.id}::uuid`;
    if (repeatable && winner?.signatureHash === signatureHash) {
      for (let i = 0; i < 10 && !(await authorizationRow(opKey)); i++) await new Promise(resolve => setTimeout(resolve, 300));
      return { ok: true, repeated: true };
    }
    return fail("A confirmação já foi usada. Tente de novo.");
  }
  const context = JSON.parse(challenge.context);
  await sql`INSERT INTO lina_chain_authorizations (op_key, session_id, identity_id, kind, account, nonce, target, data, challenge, auth, challenge_id, state)
    VALUES (${opKey}, ${sessionId}::uuid, ${identityId}, ${challenge.kind}, ${context.account}, ${context.nonce}::numeric, ${context.target ?? null}, ${context.data ?? null},
      ${challenge.challenge}, ${JSON.stringify(authToJson(toWebAuthnAuth(response)))}, ${challenge.id}::uuid, 'authorized')
    ON CONFLICT (op_key) DO UPDATE SET nonce = EXCLUDED.nonce, data = EXCLUDED.data, challenge = EXCLUDED.challenge, auth = EXCLUDED.auth,
      challenge_id = EXCLUDED.challenge_id, state = 'authorized', created_at = now()
      WHERE lina_chain_authorizations.state IN ('stale', 'failed')`;
  return { ok: true };
}


export async function authorizationRow(opKey) {
  const [row] = await database()`SELECT op_key AS "opKey", session_id AS "sessionId", identity_id AS "identityId", kind, account, nonce::text AS nonce, target, data,
      challenge, auth, state FROM lina_chain_authorizations WHERE op_key = ${opKey}`;
  return row ? { ...row, auth: authFromJson(typeof row.auth === "string" ? JSON.parse(row.auth) : row.auth) } : null;
}

// ------------------------------------------------------------------ operations

const sharesOf = quantity => BigInt(quantity) * SHARE;
export const transferOpKey = id => `transfer:${id}`;
export const redeemOpKey = id => `redemption:${id}`;

/** Readable Portuguese summary bound to the challenge (shown before the device asks for the fingerprint/PIN). */
const transferSummary = (quantity, toName) => `Transferir ${quantity} ${quantity === 1 ? "cota" : "cotas"} para ${toName}. A Lina paga a taxa de rede. Esta confirmação vale só para esta operação.`;
const redeemSummary = quantity => `Resgatar ${quantity} ${quantity === 1 ? "cota" : "cotas"} por R$ ${(quantity * SHARE_REDEMPTION_VALUE_BRL).toFixed(2).replace(".", ",")} (estimado). As cotas saem da sua conta e o Pix é liberado depois da conferência do registro público.`;

/**
 * Builds the execute() challenge for a transfer or redemption, after making sure the accounts exist,
 * the NAV is current and no other signed operation is in flight for the sender's account.
 */
export async function issueOperationChallenge({ sessionId, identityId, rp, target, recipientName }) {
  const action = target.action;
  const quantity = Number(target.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) return fail("Quantidade inválida.", 400, "INVALID");
  // A sender without an account has never received shares: refuse before creating anything on-chain.
  if ((await accountRow(sessionId, identityId))?.state !== "created") return fail("Você não tem cotas suficientes para essa operação.", 409, "NO_SHARES");
  const account = await ensureAccount(sessionId, identityId);
  const inflight = await inFlightForAccount(account.address);
  const opKey = action === "transfer" ? transferOpKey(target.id) : redeemOpKey(target.id);
  if (inflight.some(key => key !== opKey)) return fail("Aguarde a operação anterior terminar no registro público.", 409, "ACCOUNT_BUSY");
  const { token } = v2();
  let call;
  if (action === "transfer") {
    const to = await ensureAccount(sessionId, target.toIdentity);
    call = encodeFunctionData({ abi: ABI.token, functionName: "transferOrder", args: [opKeyBytes("transfer", target.id), to.address, sharesOf(quantity)] });
  } else {
    await ensureNav();
    call = encodeFunctionData({ abi: ABI.token, functionName: "redeem", args: [opKeyBytes("redemption", target.id), sharesOf(quantity)] });
  }
  const nonce = await accountNonce(account.address);
  const challenge = executeChallenge({ account: account.address, nonce, target: token, data: call });
  return storeChainChallenge({
    sessionId, identityId, rp, opKey, kind: "execute", challenge, signer: ownerSignerOf(account),
    context: { account: account.address, nonce: nonce.toString(), target: token, data: call },
    summary: action === "transfer" ? transferSummary(quantity, recipientName ?? "a pessoa de confiança") : redeemSummary(quantity),
  });
}

const staleError = () => Object.assign(new Error("A confirmação ficou desatualizada porque outra operação foi feita antes. Confirme de novo."), { code: "PASSKEY_STALE", status: 409, final: true });

/** Relays account.execute with the stored passkey authorization. Resolves to the receipt. */
async function executeAuthorized({ opKey, operation, isDone }) {
  const sql = database();
  const authorization = await authorizationRow(opKey);
  if (!authorization) throw Object.assign(new Error("Confirme a operação com o aparelho para continuar."), { code: "PASSKEY_REQUIRED", status: 401, final: true });
  const relayed = await sql`SELECT state FROM lina_chain_relays WHERE op_key = ${opKey}`;
  if (!relayed.length || relayed[0].state === "dropped") {
    const nonce = await accountNonce(authorization.account);
    if (nonce !== BigInt(authorization.nonce)) {
      if (!(await isDone().catch(() => false))) {
        await sql`UPDATE lina_chain_authorizations SET state = 'stale' WHERE op_key = ${opKey} AND state = 'authorized'`;
        throw staleError();
      }
    }
  }
  try {
    const receipt = await relay({
      opKey, sessionId: authorization.sessionId, identityId: authorization.identityId, operation, category: "user", account: authorization.account,
      request: { address: authorization.account, abi: ABI.account, functionName: "execute", args: [authorization.target, authorization.data, authorization.auth] },
      isDone,
    });
    await sql`UPDATE lina_chain_authorizations SET state = 'relayed' WHERE op_key = ${opKey}`;
    return { receipt, authorization };
  } catch (error) {
    if (error?.final) await sql`UPDATE lina_chain_authorizations SET state = 'failed' WHERE op_key = ${opKey} AND state = 'authorized'`;
    throw error;
  }
}

/** Finds the tx hash of an operation that reached the chain without our relay row (someone else relayed it). */
async function hashFromLogs(eventName, args) {
  const { publicClient, token } = v2();
  const latest = await publicClient.getBlockNumber();
  const range = BigInt(process.env.LINA_RPC_LOG_BLOCK_RANGE ?? 10);
  const event = ABI.token.find(item => item.type === "event" && item.name === eventName);
  for (let to = latest, pages = 0; pages < 30; pages++, to -= range) {
    const logs = await publicClient.getLogs({ address: token, event, args, fromBlock: to - range + 1n, toBlock: to }).catch(() => []);
    if (logs.length) return logs[0].transactionHash;
  }
  throw Object.assign(new Error("Operação já registrada; consulte novamente em instantes."), { code: "CHAIN_PENDING", status: 503 });
}

export async function mintOrderV2({ sessionId, identityId, orderId, quantity }) {
  const account = await ensureAccount(sessionId, identityId);
  const { token } = v2();
  const orderKey = orderKeyBytes(orderId);
  const amount = sharesOf(quantity);
  await auditSafe({ sessionId, identityId, subjectType: "order", subjectId: orderId, eventType: "pix_received", data: { quantity }, dedupeKey: `pix:${orderId}` });
  const receipt = await relay({
    opKey: `mint:${orderId}`, sessionId, identityId, operation: "mintOrder", category: "issuer", account: account.address,
    request: { address: token, abi: ABI.token, functionName: "mintOrder", args: [orderKey, account.address, amount] },
    isDone: () => read(token, ABI.token, "issuedOrders", [orderKey]),
  });
  let hash = receipt?.transactionHash;
  if (receipt) {
    const logs = parseEventLogs({ abi: ABI.token, eventName: "OrderIssued", logs: receipt.logs.filter(log => log.address.toLowerCase() === token.toLowerCase()) });
    if (!logs.some(log => log.args.orderId === orderKey && log.args.account.toLowerCase() === account.address.toLowerCase() && log.args.amount === amount)) {
      throw Object.assign(new Error("O recibo não contém a emissão esperada."), { code: "CHAIN_EVENT_MISMATCH", status: 503 });
    }
  } else hash = await hashFromLogs("OrderIssued", { orderId: orderKey });
  await auditSafe({ sessionId, identityId, subjectType: "order", subjectId: orderId, eventType: "shares_issued",
    data: { quantity, account: account.address, txHash: hash, txUrl: txUrl(hash) }, dedupeKey: `mint:${orderId}` });
  return hash;
}

export async function transferV2({ sessionId, identityId, transferId, quantity, toIdentity }) {
  const { token } = v2();
  const key = opKeyBytes("transfer", transferId);
  const { receipt, authorization } = await executeAuthorized({
    opKey: transferOpKey(transferId), operation: "transfer",
    isDone: () => read(token, ABI.token, "transferredOrders", [key]),
  });
  const to = await accountRow(sessionId, toIdentity);
  let hash = receipt?.transactionHash;
  if (receipt) {
    const logs = parseEventLogs({ abi: ABI.token, eventName: "OrderTransferred", logs: receipt.logs.filter(log => log.address.toLowerCase() === token.toLowerCase()) });
    if (!logs.some(log => log.args.transferId === key && log.args.from.toLowerCase() === authorization.account.toLowerCase()
      && log.args.to.toLowerCase() === to?.address.toLowerCase() && log.args.amount === sharesOf(quantity))) {
      throw Object.assign(new Error("O recibo não contém a transferência esperada."), { code: "CHAIN_EVENT_MISMATCH", status: 503 });
    }
  } else hash = await hashFromLogs("OrderTransferred", { transferId: key });
  await auditSafe({ sessionId, identityId, subjectType: "transfer", subjectId: transferId, eventType: "transfer_executed",
    data: { quantity, from: authorization.account, to: to?.address, txHash: hash, txUrl: txUrl(hash) }, dedupeKey: `transfer:${transferId}` });
  return hash;
}

/** Relays the signed redeem(). The Pix is NOT released here: lib/custody.mjs checks the Redeemed event first. */
export async function redeemV2({ sessionId, identityId, redemptionId, quantity }) {
  const { token } = v2();
  const key = opKeyBytes("redemption", redemptionId);
  const { receipt, authorization } = await executeAuthorized({
    opKey: redeemOpKey(redemptionId), operation: "redeem",
    isDone: async () => (await read(token, ABI.token, "redemptions", [key]))[0] !== "0x0000000000000000000000000000000000000000",
  });
  const hash = receipt?.transactionHash ?? await hashFromLogs("Redeemed", { redemptionId: key });
  await auditSafe({ sessionId, identityId, subjectType: "redemption", subjectId: redemptionId, eventType: "redemption_executed",
    data: { quantity, account: authorization.account, txHash: hash, txUrl: txUrl(hash) }, dedupeKey: `redeem:${redemptionId}` });
  return hash;
}

/** Publishes the NAV (setNav) when it differs from the app's redemption value or is older than LINA_NAV_MAX_AGE_SECONDS. */
export async function ensureNav() {
  const { token, publicClient } = v2();
  const [nav, updatedAt, block] = await Promise.all([read(token, ABI.token, "navE6"), read(token, ABI.token, "navUpdatedAt"), publicClient.getBlock()]);
  const maxAge = BigInt(navMaxAgeSeconds());
  if (nav === NAV_E6 && block.timestamp - updatedAt < maxAge - 3600n) return { navE6: nav, navUpdatedAt: updatedAt, published: false };
  const bucket = block.timestamp / (maxAge > 7200n ? maxAge - 3600n : maxAge);
  const receipt = await relay({
    opKey: `nav:${NAV_E6}:${bucket}`, operation: "setNav", category: "issuer",
    request: { address: token, abi: ABI.token, functionName: "setNav", args: [NAV_E6] },
  });
  await auditSafe({ subjectType: "nav", subjectId: NAV_E6.toString(), eventType: "nav_published", data: { navE6: NAV_E6.toString(), txHash: receipt?.transactionHash }, dedupeKey: `nav:${receipt?.transactionHash}` });
  return { navE6: NAV_E6, published: true, txHash: receipt?.transactionHash };
}

/** Map a thrown chain error to the { ok:false, status, error, code } shape used by wallet.mjs. */
export const chainFailure = error => ({ ok: false, status: error?.status ?? 503, error: error?.message ?? "Não foi possível concluir no registro público.", code: error?.code ?? "CHAIN_UNKNOWN", final: Boolean(error?.final) });
export { chainError };
