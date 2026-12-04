// Helpers to talk to the v2 contracts (LinaAccount, LinaAccountFactory, LinaShareV2):
// challenge encodings identical to the Solidity side, and conversion of a WebAuthn assertion
// (@simplewebauthn JSON, browser or Android Credential Manager) into the WebAuthnAuth struct.
// See docs/CONTRATOS.md. No dependency besides viem and node:crypto.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeAbiParameters, keccak256, toBytes, toHex } from "viem";

const abiDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "contracts", "abi");
export const abis = Object.fromEntries(["LinaAccount", "LinaAccountFactory", "LinaShareV2"].map(name => [name, JSON.parse(readFileSync(path.join(abiDir, `${name}.json`), "utf8"))]));

export const EXECUTE_TYPEHASH = keccak256(toBytes("LinaAccount.execute"));
export const RECOVER_TYPEHASH = keccak256(toBytes("LinaAccount.recover"));
export const CANCEL_TYPEHASH = keccak256(toBytes("LinaAccount.cancelRecovery"));

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const b32 = value => toHex(BigInt(value), { size: 32 });

/** keccak256(abi.encode(EXECUTE_TYPEHASH, chainId, account, nonce, target, keccak256(data))) */
export function executeChallenge({ chainId, account, nonce, target, data }) {
  return keccak256(encodeAbiParameters(
    [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }],
    [EXECUTE_TYPEHASH, BigInt(chainId), account, BigInt(nonce), target, keccak256(data)],
  ));
}

/** keccak256(abi.encode(RECOVER_TYPEHASH, chainId, account, nonce, newQx, newQy)) */
export function recoverChallenge({ chainId, account, nonce, newQx, newQy }) {
  return keccak256(encodeAbiParameters(
    [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }, { type: "bytes32" }],
    [RECOVER_TYPEHASH, BigInt(chainId), account, BigInt(nonce), newQx, newQy],
  ));
}

/** keccak256(abi.encode(CANCEL_TYPEHASH, chainId, account, nonce, pendingQx, pendingQy)) */
export function cancelChallenge({ chainId, account, nonce, pendingQx, pendingQy }) {
  return keccak256(encodeAbiParameters(
    [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "bytes32" }, { type: "bytes32" }],
    [CANCEL_TYPEHASH, BigInt(chainId), account, BigInt(nonce), pendingQx, pendingQy],
  ));
}

/** The value to pass as WebAuthn `challenge`: base64url (no padding) of the 32 raw bytes. */
export const challengeToBase64url = challenge => Buffer.from(toBytes(challenge)).toString("base64url");

/** Parses a DER ECDSA signature into { r, s } and normalizes s to the low half (required by OZ P256). */
export function derToRS(der) {
  const bytes = Buffer.from(der);
  if (bytes[0] !== 0x30) throw new Error("assinatura não é DER");
  let offset = 2;
  if (bytes[1] & 0x80) offset = 2 + (bytes[1] & 0x7f);
  const readInt = () => {
    if (bytes[offset] !== 0x02) throw new Error("DER inválido");
    const length = bytes[offset + 1];
    const value = BigInt(`0x${bytes.subarray(offset + 2, offset + 2 + length).toString("hex") || "0"}`);
    offset += 2 + length;
    return value;
  };
  const r = readInt();
  let s = readInt();
  if (s > P256_N / 2n) s = P256_N - s;
  return { r: b32(r), s: b32(s) };
}

/**
 * Converts an assertion response (fields base64url, as produced by @simplewebauthn/browser startAuthentication
 * or by Android Credential Manager's GetCredentialResponse JSON) into LinaAccount's WebAuthnAuth struct.
 */
export function toWebAuthnAuth(response) {
  const r = response.response ?? response;
  const clientDataJSON = Buffer.from(r.clientDataJSON, "base64url").toString("utf8");
  const challengeIndex = clientDataJSON.indexOf('"challenge":"');
  const typeIndex = clientDataJSON.indexOf('"type":"webauthn.get"');
  if (challengeIndex < 0 || typeIndex < 0) throw new Error("clientDataJSON sem challenge/type");
  const { r: sigR, s: sigS } = derToRS(Buffer.from(r.signature, "base64url"));
  return {
    r: sigR,
    s: sigS,
    challengeIndex: BigInt(challengeIndex),
    typeIndex: BigInt(typeIndex),
    authenticatorData: toHex(Buffer.from(r.authenticatorData, "base64url")),
    clientDataJSON,
  };
}

/**
 * Extracts { qx, qy } (bytes32 hex) from a COSE_Key (EC2, P-256, alg -7), e.g. the
 * `credential.publicKey` stored by @simplewebauthn/server verifyRegistrationResponse.
 * Minimal CBOR map reader: keys -2 (x) and -3 (y) are 32-byte byte strings.
 */
export function coseToQxQy(cose) {
  const bytes = Buffer.from(cose);
  const find = (label, from) => {
    // CBOR negative int -2 => 0x21, -3 => 0x22; byte string of 32 => 0x58 0x20
    const index = bytes.indexOf(Buffer.from([label === -2 ? 0x21 : 0x22, 0x58, 0x20]), from);
    if (index < 0) throw new Error(`COSE sem coordenada ${label}`);
    return index;
  };
  const xi = find(-2, 0);
  const yi = find(-3, xi + 35);
  return { qx: toHex(bytes.subarray(xi + 3, xi + 35)), qy: toHex(bytes.subarray(yi + 3, yi + 35)) };
}

/** Same as coseToQxQy, from an uncompressed SEC1 point (0x04 || x || y), e.g. Android getPublicKey() SPKI tail. */
export function uncompressedToQxQy(point) {
  const bytes = Buffer.from(point);
  const tail = bytes.subarray(bytes.length - 65);
  if (tail[0] !== 0x04) throw new Error("ponto não comprimido esperado");
  return { qx: toHex(tail.subarray(1, 33)), qy: toHex(tail.subarray(33, 65)) };
}
