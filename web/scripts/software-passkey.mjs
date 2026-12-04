// A software WebAuthn authenticator for tests: it makes the same registration and assertion responses a
// phone or laptop would, so the API can be exercised end to end without a person touching a sensor.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

const sha256 = value => createHash("sha256").update(value).digest();
const b64 = bytes => isoBase64URL.fromBuffer(new Uint8Array(bytes));

export class SoftPasskey {
  constructor({ origin, rpID }) {
    this.origin = origin;
    this.rpID = rpID;
    this.credentialId = randomBytes(32);
    this.counter = 0;
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.privateKey = privateKey;
    const jwk = publicKey.export({ format: "jwk" });
    this.x = Buffer.from(jwk.x, "base64url");
    this.y = Buffer.from(jwk.y, "base64url");
  }

  #authData(flags, attested) {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(this.counter);
    const parts = [sha256(this.rpID), Buffer.from([flags]), counter];
    if (attested) {
      const length = Buffer.alloc(2);
      length.writeUInt16BE(this.credentialId.length);
      const cose = isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, this.x], [-3, this.y]]));
      parts.push(Buffer.alloc(16), length, this.credentialId, Buffer.from(cose));
    }
    return Buffer.concat(parts);
  }

  /** Answers the registration options of the server. */
  create(options, { origin = this.origin } = {}) {
    const clientData = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin, crossOrigin: false }));
    const attestation = isoCBOR.encode(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", this.#authData(0x45, true)]]));
    return {
      id: b64(this.credentialId), rawId: b64(this.credentialId), type: "public-key", clientExtensionResults: {},
      response: { clientDataJSON: b64(clientData), attestationObject: b64(attestation), transports: ["internal"] },
    };
  }

  /** Answers the assertion options of the server. `flags` 0x05 is user present and verified. */
  get(options, { origin = this.origin, flags = 0x05 } = {}) {
    this.counter += 1;
    const clientData = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: options.challenge, origin, crossOrigin: false }));
    const authData = this.#authData(flags, false);
    const signature = sign("sha256", Buffer.concat([authData, sha256(clientData)]), this.privateKey);
    return {
      id: b64(this.credentialId), rawId: b64(this.credentialId), type: "public-key", clientExtensionResults: {},
      response: { clientDataJSON: b64(clientData), authenticatorData: b64(authData), signature: b64(signature) },
    };
  }
}

/**
 * Signs operations for a test session. `call(body)` posts to the API and resolves to `{ status, data }`.
 * One software credential is kept per profile, as a real device would hold one per account.
 */
export function createSigner({ call, origin, rpID }) {
  const keys = new Map();
  const signer = { lastRefusal: null };
  const keyFor = profile => keys.get(profile) ?? keys.set(profile, new SoftPasskey({ origin, rpID })).get(profile);
  return Object.assign(signer, {
    keyFor,
    async prove(profile, target) {
      const key = keyFor(profile);
      let challenge = await call({ action: "passkeyChallenge", profileId: profile, target });
      if (challenge.data.kind === "register") {
        const registered = await call({ action: "passkeyRegister", profileId: profile, passkey: { challengeId: challenge.data.challengeId, response: key.create(challenge.data.options) } });
        if (registered.status !== 200) throw new Error(`cadastro da passkey falhou: ${registered.status}`);
        challenge = await call({ action: "passkeyChallenge", profileId: profile, target });
      }
      if (challenge.data.kind === "demo") return challenge.data.proof; // server-held demo key (v2 chain challenge)
      if (!challenge.data.options) { signer.lastRefusal = challenge; return null; } // refused before signing (e.g. no shares in the public registry)
      return { challengeId: challenge.data.challengeId, response: key.get(challenge.data.options) };
    },
  });
}

/** The operation the server expects each signed action to cover. */
export function targetFor(body) {
  return { action: body.action, id: body.transferId ?? body.redemptionId ?? "", quantity: body.quantity ?? "", toIdentity: body.toIdentity ?? "" };
}
