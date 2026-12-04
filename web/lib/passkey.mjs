import { createHash, randomBytes, randomUUID } from "node:crypto";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { database } from "./db.mjs";
import { createDemoRegistration, demoCredentialId, signDemoAssertion } from "./demo-signer.mjs";

// A passkey signs the exact operation: the WebAuthn challenge is sha256(nonce + hash of the operation),
// where the server rebuilds that hash from the request it is about to execute. The API never sees a
// private key, PIN or fingerprint; it stores only each credential's public key.

const CHALLENGE_TTL_SECONDS = 120;
const REPLAY_WINDOW_SECONDS = 600;
// SHA-256 of the certificate that signs the demo APK. Android reports it as the assertion origin.
const DEMO_APK_CERT_SHA256 = "FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C";

const sha256 = value => createHash("sha256").update(value).digest();
const androidOrigin = fingerprint => `android:apk-key-hash:${isoBase64URL.fromBuffer(Buffer.from(fingerprint.replaceAll(":", ""), "hex"))}`;

/** `required` (default) makes purchases, transfers and redemptions need a passkey signature. */
export function passkeyMode() {
  return process.env.LINA_PASSKEY_MODE === "off" ? "off" : "required";
}

/** Relying party: the web origin of this request plus the signed Android app. */
export function relyingParty(request) {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim();
  const rpID = process.env.LINA_WEBAUTHN_RP_ID || host.replace(/:\d+$/, "");
  const local = rpID === "localhost";
  const web = local ? `${request.headers.get("x-forwarded-proto") ?? "http"}://${host}` : `https://${rpID}`;
  const fingerprints = (process.env.LINA_ANDROID_CERT_SHA256 ?? DEMO_APK_CERT_SHA256).split(",").map(item => item.trim()).filter(Boolean);
  return { rpID, origins: [web, ...fingerprints.map(androidOrigin)] };
}

/** Canonical text for one operation. Both sides of the check derive the same hash from the same fields. */
export function actionHash({ action, identityId, id = "", quantity = "", toIdentity = "" }) {
  return sha256(`${action}|${identityId}|${id}|${quantity}|${toIdentity}`).toString("hex");
}

const challengeBytes = (nonce, hash) => sha256(`${nonce}:${hash}`);
const userIdFor = (sessionId, identityId) => new Uint8Array(sha256(`lina:passkey:${sessionId}:${identityId}`));

async function sessionName(sql, sessionId) {
  const [row] = await sql`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  return row?.name ?? null;
}

const failure = (error, status = 401) => ({ ok: false, status, error, code: "PASSKEY_REQUIRED" });

async function storeChallenge(sql, { sessionId, identityId, purpose, hash }) {
  const id = randomUUID();
  const nonce = randomBytes(16).toString("hex");
  await sql`INSERT INTO lina_demo_passkey_challenges (id, session_id, identity_id, purpose, nonce, action_hash, expires_at)
    VALUES (${id}::uuid, ${sessionId}::uuid, ${identityId}, ${purpose}, ${nonce}, ${hash}, now() + (${CHALLENGE_TTL_SECONDS} * interval '1 second'))`;
  return { id, bytes: challengeBytes(nonce, hash) };
}

/**
 * Starts a confirmation. Without a credential the answer asks the device to create one; with a credential
 * it asks the device to sign the operation described by `payload`.
 */
export async function issueChallenge({ sessionId, identityId, payload, rp }) {
  const sql = database();
  const [credential] = await sql`SELECT credential_id AS "id", transports FROM lina_demo_passkeys
    WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`;
  if (!credential) {
    const challenge = await storeChallenge(sql, { sessionId, identityId, purpose: "register", hash: "register" });
    const options = await generateRegistrationOptions({
      rpName: "Lina",
      rpID: rp.rpID,
      userName: identityId === "guardian" ? "Pessoa de confiança" : (await sessionName(sql, sessionId)) ?? "Luiza Moya",
      userID: userIdFor(sessionId, identityId),
      challenge: challenge.bytes,
      attestationType: "none",
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    return { kind: "register", challengeId: challenge.id, options };
  }
  const challenge = await storeChallenge(sql, { sessionId, identityId, purpose: "sign", hash: actionHash({ ...payload, identityId }) });
  const options = await generateAuthenticationOptions({
    rpID: rp.rpID,
    challenge: challenge.bytes,
    userVerification: "required",
    allowCredentials: [{ id: credential.id, transports: credential.transports ? JSON.parse(credential.transports) : undefined }],
  });
  return { kind: "sign", challengeId: challenge.id, options };
}

async function claimChallenge(sql, { challengeId, sessionId, identityId, purpose }) {
  const [row] = await sql`SELECT nonce, action_hash AS "hash", used_at AS "usedAt", signature_hash AS "signatureHash",
      expires_at < now() AS expired, created_at < now() - (${REPLAY_WINDOW_SECONDS} * interval '1 second') AS stale
    FROM lina_demo_passkey_challenges
    WHERE id = ${challengeId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND purpose = ${purpose}`;
  return row ?? null;
}

/** Stores the public key of a credential the device just created. */
export async function registerPasskey({ sessionId, identityId, proof, rp }) {
  const sql = database();
  const challenge = proof?.challengeId ? await claimChallenge(sql, { challengeId: proof.challengeId, sessionId, identityId, purpose: "register" }) : null;
  if (!challenge || challenge.usedAt || challenge.expired) return failure("A confirmação expirou. Tente de novo.");
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: proof.response,
      expectedChallenge: isoBase64URL.fromBuffer(challengeBytes(challenge.nonce, challenge.hash)),
      expectedOrigin: rp.origins,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
    });
  } catch {
    return failure("Não foi possível confirmar o aparelho. Tente de novo.");
  }
  if (!verification.verified) return failure("Não foi possível confirmar o aparelho. Tente de novo.");
  const { credential } = verification.registrationInfo;
  const [claimed] = await sql`UPDATE lina_demo_passkey_challenges SET used_at = now()
    WHERE id = ${proof.challengeId}::uuid AND used_at IS NULL RETURNING id`;
  if (!claimed) return failure("A confirmação já foi usada. Tente de novo.");
  await sql`INSERT INTO lina_demo_passkeys (credential_id, session_id, identity_id, public_key, counter, transports)
    VALUES (${credential.id}, ${sessionId}::uuid, ${identityId}, ${isoBase64URL.fromBuffer(credential.publicKey)}, ${credential.counter},
      ${credential.transports ? JSON.stringify(credential.transports) : null})
    ON CONFLICT (credential_id) DO NOTHING`;
  return { ok: true };
}

/**
 * Checks that the passkey signed this exact operation. A challenge works once. An operation keyed by its own id
 * (transfer, redemption) may repeat the same signed request, so a retry after a lost response still goes through.
 */
export async function verifyActionSignature({ sessionId, identityId, payload, proof, rp, repeatable = false }) {
  if (passkeyMode() === "off") return { ok: true };
  const sql = database();
  if (!proof?.challengeId || !proof.response?.id) return failure("Confirme com a digital ou o PIN do aparelho para continuar.");
  const challenge = await claimChallenge(sql, { challengeId: proof.challengeId, sessionId, identityId, purpose: "sign" });
  if (!challenge) return failure("A confirmação expirou. Tente de novo.");
  const hash = actionHash({ ...payload, identityId });
  if (challenge.hash !== hash) return failure("A confirmação não corresponde a esta operação.");
  const signatureHash = sha256(String(proof.response.response?.signature ?? "")).toString("hex");
  if (challenge.usedAt) {
    if (repeatable && !challenge.stale && challenge.signatureHash === signatureHash) return { ok: true };
    return failure("A confirmação já foi usada. Tente de novo.");
  }
  if (challenge.expired) return failure("A confirmação expirou. Tente de novo.");

  const [credential] = await sql`SELECT credential_id AS "id", public_key AS "publicKey", counter, transports FROM lina_demo_passkeys
    WHERE credential_id = ${proof.response.id} AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND revoked_at IS NULL`;
  if (!credential) return failure("Aparelho não reconhecido para esta conta.");
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: proof.response,
      expectedChallenge: isoBase64URL.fromBuffer(challengeBytes(challenge.nonce, hash)),
      expectedOrigin: rp.origins,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
      credential: {
        id: credential.id,
        publicKey: isoBase64URL.toBuffer(credential.publicKey),
        counter: Number(credential.counter),
        transports: credential.transports ? JSON.parse(credential.transports) : undefined,
      },
    });
  } catch {
    return failure("Não foi possível confirmar com o aparelho. Tente de novo.");
  }
  if (!verification.verified) return failure("Não foi possível confirmar com o aparelho. Tente de novo.");
  const [claimed] = await sql`UPDATE lina_demo_passkey_challenges SET used_at = now(), signature_hash = ${signatureHash}
    WHERE id = ${proof.challengeId}::uuid AND used_at IS NULL RETURNING id`;
  if (!claimed) return failure("A confirmação já foi usada. Tente de novo.");
  await sql`UPDATE lina_demo_passkeys SET counter = ${verification.authenticationInfo.newCounter} WHERE credential_id = ${credential.id}`;
  return { ok: true };
}

// ---- Demo profiles -------------------------------------------------------------------------------------
// A ready-made demo session (no wallet name typed) lets the server sign for its profiles with a server-held
// software key (lib/demo-signer.mjs). Enrollment and assertions still go through registerPasskey and
// verifyActionSignature above, exactly like a phone's passkey.

const demoProfileKey = (sessionId, identityId) => `${sessionId}:${identityId}`;

/** Demo signing is only for ready-made demo sessions; a wallet created with a name needs a real passkey. */
async function isDemoSession(sql, sessionId) {
  const [row] = await sql`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  return Boolean(row) && !row.name;
}

const demoFailure = () => ({ ok: false, status: 403, error: "Confirmação de demonstração disponível só nos perfis prontos.", code: "DEMO_SIGNER_UNAVAILABLE" });

/** Registers this profile's demo key when the profile has no credential yet. */
export async function enrollDemoPasskey({ sessionId, identityId, rp }) {
  const sql = database();
  if (!await isDemoSession(sql, sessionId)) return demoFailure();
  const [existing] = await sql`SELECT credential_id AS "id" FROM lina_demo_passkeys
    WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} ORDER BY created_at DESC LIMIT 1`;
  if (existing) return { ok: true };
  const challenge = await storeChallenge(sql, { sessionId, identityId, purpose: "register", hash: "register" });
  const response = createDemoRegistration({
    profileKey: demoProfileKey(sessionId, identityId), challenge: isoBase64URL.fromBuffer(challenge.bytes), origin: rp.origins[0], rpId: rp.rpID,
  });
  return registerPasskey({ sessionId, identityId, proof: { challengeId: challenge.id, response }, rp });
}

/** Signs an issued, unused "sign" challenge with the profile's demo key and returns the proof for the operation. */
export async function signDemoChallenge({ sessionId, identityId, challengeId, rp }) {
  const sql = database();
  if (!await isDemoSession(sql, sessionId)) return demoFailure();
  const challenge = challengeId ? await claimChallenge(sql, { challengeId, sessionId, identityId, purpose: "sign" }) : null;
  if (!challenge || challenge.usedAt || challenge.expired) return failure("A confirmação expirou. Tente de novo.");
  // After a guardian recovery the profile signs with its new demo key (lina_demo_passkeys.demo_profile_key).
  const [credential] = await sql`SELECT credential_id AS "id", demo_profile_key AS "demoProfileKey" FROM lina_demo_passkeys
    WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`;
  const profileKey = credential?.demoProfileKey ?? demoProfileKey(sessionId, identityId);
  if (credential?.id !== demoCredentialId(profileKey)) return demoFailure();
  const { response } = signDemoAssertion({
    profileKey, challenge: isoBase64URL.fromBuffer(challengeBytes(challenge.nonce, challenge.hash)), origin: rp.origins[0], rpId: rp.rpID,
  });
  return { ok: true, proof: { challengeId, response } };
}
