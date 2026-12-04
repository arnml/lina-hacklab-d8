// Passkey proof against a running server (run it with LINA_CHAIN_MODE=simulation to skip the chain):
// every purchase, transfer and redemption needs a signature that covers that exact operation.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { SoftPasskey, createSigner, targetFor } from "./software-passkey.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const BASE_URL = process.env.LINA_TEST_URL ?? "http://localhost:3108";
const ENDPOINT = `${BASE_URL}/api/demo`;
const url = new URL(BASE_URL);

async function session() {
  let cookie;
  const call = async body => {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, data: await response.json() };
  };
  const signIn = await call({ action: "signIn" });
  assert.equal(signIn.status, 200);
  assert.equal(signIn.data.passkeyMode, "required", "rode o servidor sem LINA_PASSKEY_MODE=off");
  return { call, signer: createSigner({ call, origin: url.origin, rpID: url.hostname }) };
}

const { call, signer } = await session();
const signed = async (body, profile = "luiza") => call({ ...body, passkey: await signer.prove(profile, targetFor(body)) });

// 1. Without a signature nothing runs.
for (const body of [{ action: "create", quantity: 1 }, { action: "redeem", redemptionId: randomUUID(), quantity: 1 }, { action: "transfer", transferId: randomUUID(), quantity: 1, toIdentity: "guardian" }]) {
  const refused = await call(body);
  assert.equal(refused.status, 401, `${body.action} sem passkey deve ser recusado`);
  assert.equal(refused.data.code, "PASSKEY_REQUIRED");
}

// 2. A purchase signed by the device is accepted (the first signature also registers the credential).
const created = await signed({ action: "create", quantity: 2 });
assert.equal(created.status, 201);
const { orderId } = created.data;
assert.ok(orderId);

// 3. The same signature cannot buy twice.
const replayProof = await signer.prove("luiza", targetFor({ action: "create", quantity: 1 }));
assert.equal((await call({ action: "create", quantity: 1, passkey: replayProof })).status, 201);
assert.equal((await call({ action: "create", quantity: 1, passkey: replayProof })).status, 401, "assinatura reutilizada em compra");

// 4. A signature for one quantity does not authorize another, nor another operation.
const forOne = await signer.prove("luiza", targetFor({ action: "create", quantity: 1 }));
assert.equal((await call({ action: "create", quantity: 3, passkey: forOne })).status, 401, "quantidade diferente");
const forTransfer = await signer.prove("luiza", targetFor({ action: "transfer", transferId: randomUUID(), quantity: 1, toIdentity: "guardian" }));
assert.equal((await call({ action: "create", quantity: 1, passkey: forTransfer })).status, 401, "operação diferente");

// 5. A signature from a different key is refused, as is a user-verification-less assertion.
const impostor = new SoftPasskey({ origin: url.origin, rpID: url.hostname });
impostor.credentialId = signer.keyFor("luiza").credentialId;
const challenge = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor({ action: "create", quantity: 1 }) });
assert.equal(challenge.data.kind, "sign");
assert.equal((await call({ action: "create", quantity: 1, passkey: { challengeId: challenge.data.challengeId, response: impostor.get(challenge.data.options) } })).status, 401, "chave diferente");
const challengeNoUv = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor({ action: "create", quantity: 1 }) });
assert.equal((await call({ action: "create", quantity: 1, passkey: { challengeId: challengeNoUv.data.challengeId, response: signer.keyFor("luiza").get(challengeNoUv.data.options, { flags: 0x01 }) } })).status, 401, "sem verificação do usuário");
const challengeOrigin = await call({ action: "passkeyChallenge", profileId: "luiza", target: targetFor({ action: "create", quantity: 1 }) });
assert.equal((await call({ action: "create", quantity: 1, passkey: { challengeId: challengeOrigin.data.challengeId, response: signer.keyFor("luiza").get(challengeOrigin.data.options, { origin: "https://phishing.example" }) } })).status, 401, "origem falsa");

// 6. Another session cannot use this session's challenge.
const other = await session();
assert.equal((await other.call({ action: "create", quantity: 1, passkey: replayProof })).status, 401, "outra sessão");

// 7. A redemption and a transfer need the balance first; the signed request may be retried with the same signature.
const simulation = process.env.LINA_CHAIN_MODE !== "sepolia";
if (simulation) {
  await call({ action: "pay", orderId });
  assert.equal((await call({ action: "register", orderId })).status, 200);
  const redemptionId = randomUUID();
  const redeemBody = { action: "redeem", redemptionId, quantity: 1 };
  const passkey = await signer.prove("luiza", targetFor(redeemBody));
  const first = await call({ ...redeemBody, passkey });
  const retry = await call({ ...redeemBody, passkey });
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200, "a mesma requisição assinada pode ser repetida");
  assert.equal(retry.data.balance, first.data.balance, "a repetição não desconta de novo");
  const transferBody = { action: "transfer", transferId: randomUUID(), quantity: 1, toIdentity: "guardian" };
  const transferProof = await signer.prove("luiza", targetFor(transferBody));
  assert.equal((await call({ ...transferBody, passkey: transferProof })).status, 200);
  assert.equal((await call({ ...transferBody, quantity: 2, passkey: transferProof })).status, 401, "assinatura de 1 cota não vale para 2");
}
// 7. A new person names the wallet; the name reaches the profile and the passkey, and bad names are refused.
{
  let cookie;
  const named = async body => {
    const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, data: await response.json() };
  };
  for (const bad of ["", "A", "<script>", "1234", "x".repeat(40)]) assert.equal((await named({ action: "signIn", displayName: bad })).status, 400, `nome inválido: ${bad}`);
  const welcome = await named({ action: "signIn", displayName: "  Ana   Souza " });
  assert.equal(welcome.status, 200);
  assert.equal(welcome.data.profile.displayName, "Ana Souza");
  assert.equal(welcome.data.profile.pixDestination, "Ana Souza ••42");
  const enroll = await named({ action: "passkeyChallenge", profileId: "luiza", target: targetFor({ action: "enroll" }) });
  if (enroll.data.kind === "register") assert.equal(enroll.data.options.user.name, "Ana Souza", "a passkey leva o nome digitado");
  const anaSigner = createSigner({ call: named, origin: url.origin, rpID: url.hostname });
  const body = { action: "create", quantity: 1 };
  assert.equal((await named({ ...body, passkey: await anaSigner.prove("luiza", targetFor(body)) })).status, 201, "compra assinada da carteira nova");
  assert.equal((await named({ action: "signIn", profileId: "guardian" })).data.profile.displayName, "Pessoa de confiança");
}
console.log("Passkey: sem assinatura recusa; compra, transferência e resgate só com assinatura da operação exata; reuso, quantidade, operação, chave, origem e sessão errados recusados.");
