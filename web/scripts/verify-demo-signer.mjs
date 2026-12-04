// Offline check of lib/demo-signer.mjs: its enrollment and assertions pass @simplewebauthn's verification,
// signatures are low-s, and the key of a profile is stable. Run: node scripts/verify-demo-signer.mjs
import assert from "node:assert/strict";
import { verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { createDemoRegistration, getDemoPublicKey, signDemoAssertion } from "../lib/demo-signer.mjs";

const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const origin = "http://localhost:3108";
const rpId = "localhost";
const challenge = Buffer.from("lina-demo-signer-check-0123456789").toString("base64url");
const profileKey = "00000000-0000-4000-8000-000000000000:luiza";

const registration = await verifyRegistrationResponse({
  response: createDemoRegistration({ profileKey, challenge, origin, rpId }),
  expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
});
assert.ok(registration.verified, "registration verifies");
const { credential } = registration.registrationInfo;
assert.equal(credential.id, getDemoPublicKey({ profileKey }).credentialId);

for (let round = 0; round < 25; round += 1) {
  const signed = signDemoAssertion({ profileKey, challenge, origin, rpId });
  assert.ok(BigInt(signed.signature.s) <= N >> 1n, "low-s signature");
  const result = await verifyAuthenticationResponse({
    response: signed.response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
    credential: { id: credential.id, publicKey: credential.publicKey, counter: credential.counter },
  });
  assert.ok(result.verified, "assertion verifies");
}
const wrong = signDemoAssertion({ profileKey, challenge: Buffer.from("other").toString("base64url"), origin, rpId });
await assert.rejects(verifyAuthenticationResponse({
  response: wrong.response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
  credential: { id: credential.id, publicKey: credential.publicKey, counter: credential.counter },
}));
assert.deepEqual(getDemoPublicKey({ profileKey }), getDemoPublicKey({ profileKey }));
assert.notEqual(getDemoPublicKey({ profileKey }).x, getDemoPublicKey({ profileKey: `${profileKey}x` }).x);
console.log("demo signer: registration and 25 assertions verified (low-s); wrong challenge rejected");
