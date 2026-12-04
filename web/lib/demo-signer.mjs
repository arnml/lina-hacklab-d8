// Server-held software passkeys for the ready-made demo profiles (Luiza and her trusted person).
//
// Evaluators often use desktop browsers without a platform authenticator, so a demo profile cannot rely on
// the visitor's device. Instead the server keeps one P-256 key per demo profile and produces the same
// WebAuthn artifacts a phone would: a "none" attestation at enrollment and, for each operation, an assertion
// (authenticatorData + clientDataJSON carrying the server challenge + ECDSA signature). Those artifacts go
// through the exact verification path of a real passkey (lib/passkey.mjs → @simplewebauthn/server).
//
// Keys are derived deterministically from a server secret and the `profileKey`, so the same profile always
// has the same public key (x, y). That lets a later step register the key on-chain and verify the very same
// assertions with a P-256 verifier. Signatures are normalised to low-s for that reason.
//
// Usage:
//   getDemoPublicKey({ profileKey })                                  → { credentialId, x, y, cose, uncompressed }
//   createDemoRegistration({ profileKey, challenge, origin, rpId })   → RegistrationResponseJSON
//   signDemoAssertion({ profileKey, challenge, origin, rpId })        → { response, authenticatorData, clientDataJSON,
//                                                                         messageHash, signature: { der, r, s } }
// `challenge` is the base64url challenge the server issued; `profileKey` is any stable string
// (lib/passkey.mjs uses `${sessionId}:${identityId}`, so each visitor's demo profile has its own key).
import { createECDH, createHash, createHmac, createPrivateKey, sign } from "node:crypto";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

// P-256 group order.
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const HALF_N = N >> 1n;
// Flags: user present (0x01) + user verified (0x04); 0x40 adds attested credential data at enrollment.
const FLAGS_ASSERT = 0x05;
const FLAGS_CREATE = 0x45;

const DEV_SECRET = "lina-demo-signer:development-only-secret";
let warned = false;

function secret() {
  const value = process.env.LINA_DEMO_SIGNER_SECRET;
  if (value && value.length >= 16) return value;
  // Without a dedicated secret, derive one from the issuer key that the server already keeps private.
  const issuerKey = process.env.LINA_ISSUER_PRIVATE_KEY;
  if (issuerKey && issuerKey.length >= 32) return createHmac("sha256", issuerKey).update("lina:demo-signer-secret:v1").digest("hex");
  if (!warned && process.env.NODE_ENV === "production") {
    warned = true;
    console.warn("LINA_DEMO_SIGNER_SECRET is not set; demo profiles use the development signing secret.");
  }
  return DEV_SECRET;
}

const sha256 = value => createHash("sha256").update(value).digest();
const b64 = bytes => isoBase64URL.fromBuffer(new Uint8Array(bytes));
const toHex = bytes => `0x${Buffer.from(bytes).toString("hex")}`;
const bigToBuf = value => Buffer.from(value.toString(16).padStart(64, "0"), "hex");

const cache = new Map();

/** Derives (and caches) the key pair of one demo profile. */
function keyFor(profileKey) {
  const key = String(profileKey ?? "");
  if (!key) throw new Error("profileKey is required");
  const cached = cache.get(key);
  if (cached) return cached;
  let scalar = 0n;
  for (let round = 0; scalar === 0n; round += 1) {
    const digest = createHmac("sha256", secret()).update(`lina:demo-signer:v1:${round}:${key}`).digest("hex");
    scalar = BigInt(`0x${digest}`) % N;
  }
  const d = bigToBuf(scalar);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(d);
  const point = ecdh.getPublicKey(); // 0x04 || x || y
  const x = point.subarray(1, 33);
  const y = point.subarray(33, 65);
  const privateKey = createPrivateKey({ key: { kty: "EC", crv: "P-256", d: d.toString("base64url"), x: x.toString("base64url"), y: y.toString("base64url") }, format: "jwk" });
  const credentialId = sha256(`lina:demo-credential:v1:${key}:${x.toString("hex")}`);
  const cose = Buffer.from(isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, x], [-3, y]])));
  const entry = { privateKey, x, y, point, credentialId, cose };
  cache.set(key, entry);
  return entry;
}

/** Public data of a demo profile's key: credential id (base64url) and the P-256 point as hex. */
export function getDemoPublicKey({ profileKey }) {
  const { credentialId, x, y, point, cose } = keyFor(profileKey);
  return { credentialId: b64(credentialId), x: toHex(x), y: toHex(y), uncompressed: toHex(point), cose: b64(cose) };
}

/** The base64url credential id a profile's demo key registers with. */
export const demoCredentialId = profileKey => b64(keyFor(profileKey).credentialId);

function authenticatorData(rpId, flags, attested) {
  // The counter stays 0: the key is stateless, and WebAuthn accepts a counter that is always zero.
  const parts = [sha256(rpId), Buffer.from([flags]), Buffer.alloc(4)];
  if (attested) {
    const length = Buffer.alloc(2);
    length.writeUInt16BE(attested.credentialId.length);
    parts.push(Buffer.alloc(16), length, attested.credentialId, attested.cose);
  }
  return Buffer.concat(parts);
}

/** Enrollment: a "none" attestation for the profile's key, answering the server's registration challenge. */
export function createDemoRegistration({ profileKey, challenge, origin, rpId }) {
  const key = keyFor(profileKey);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }));
  const authData = authenticatorData(rpId, FLAGS_CREATE, key);
  const attestationObject = isoCBOR.encode(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
  const id = b64(key.credentialId);
  return {
    id, rawId: id, type: "public-key", clientExtensionResults: {}, authenticatorAttachment: "platform",
    response: { clientDataJSON: b64(clientDataJSON), attestationObject: b64(attestationObject), transports: ["internal"] },
  };
}

/** Reads r and s from a DER ECDSA signature. */
function parseDer(der) {
  let offset = 2;
  const read = () => {
    const length = der[offset + 1];
    const value = der.subarray(offset + 2, offset + 2 + length);
    offset += 2 + length;
    return BigInt(`0x${value.toString("hex") || "0"}`);
  };
  return { r: read(), s: read() };
}

function encodeDer(r, s) {
  const integer = value => {
    let bytes = Buffer.from(value.toString(16).padStart(64, "0"), "hex");
    while (bytes.length > 1 && bytes[0] === 0 && bytes[1] < 0x80) bytes = bytes.subarray(1);
    if (bytes[0] >= 0x80) bytes = Buffer.concat([Buffer.from([0]), bytes]);
    return Buffer.concat([Buffer.from([0x02, bytes.length]), bytes]);
  };
  const body = Buffer.concat([integer(r), integer(s)]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

/**
 * Signs one WebAuthn assertion for the server `challenge` (base64url), as a platform authenticator would.
 * `response` is an AuthenticationResponseJSON ready for verifyAuthenticationResponse; the other fields are the
 * raw pieces an on-chain verifier needs (message = authenticatorData || sha256(clientDataJSON)).
 */
export function signDemoAssertion({ profileKey, challenge, origin, rpId }) {
  if (typeof challenge !== "string" || !challenge) throw new Error("challenge is required");
  const key = keyFor(profileKey);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin, crossOrigin: false }));
  const authData = authenticatorData(rpId, FLAGS_ASSERT, null);
  const message = Buffer.concat([authData, sha256(clientDataJSON)]);
  let { r, s } = parseDer(sign("sha256", message, key.privateKey));
  if (s > HALF_N) s = N - s;
  const der = encodeDer(r, s);
  const id = b64(key.credentialId);
  return {
    response: {
      id, rawId: id, type: "public-key", clientExtensionResults: {}, authenticatorAttachment: "platform",
      response: { clientDataJSON: b64(clientDataJSON), authenticatorData: b64(authData), signature: b64(der) },
    },
    authenticatorData: toHex(authData),
    clientDataJSON: clientDataJSON.toString("utf8"),
    messageHash: toHex(sha256(message)),
    signature: { der: toHex(der), r: toHex(bigToBuf(r)), s: toHex(bigToBuf(s)) },
  };
}
