// HTTP check of the ready-made demo profiles: the server-signed proof passes the normal passkey check,
// a proof cannot be reused for another operation, each visitor gets an isolated session, and a wallet
// created with a name cannot use server signing. Run against a server: LINA_TEST_URL=http://localhost:3108
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const ENDPOINT = `${process.env.LINA_TEST_URL ?? "http://localhost:3108"}/api/demo`;

async function call(body, cookie) {
  const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

const visitorA = await call({ action: "signIn", profileId: "luiza" });
const visitorB = await call({ action: "signIn", profileId: "luiza" });
assert.equal(visitorA.status, 200);
assert.equal(visitorA.data.demoProfile, true);
assert.notEqual(visitorA.cookie, visitorB.cookie, "each visitor has an own session");

if (visitorA.data.passkeyMode === "off") {
  console.log("LINA_PASSKEY_MODE=off: demo signing skipped.");
  process.exit(0);
}
const target = { action: "create", id: "", quantity: 1, toIdentity: "" };
const signed = await call({ action: "demoSign", profileId: "luiza", target }, visitorA.cookie);
assert.equal(signed.status, 200);
assert.equal(signed.data.kind, "demo");
const created = await call({ action: "create", quantity: 1, profileId: "luiza", passkey: signed.data.proof }, visitorA.cookie);
assert.equal(created.status, 201, JSON.stringify(created.data));
const replay = await call({ action: "create", quantity: 1, profileId: "luiza", passkey: signed.data.proof }, visitorA.cookie);
assert.equal(replay.status, 401, "a used proof does not sign a second order");
const otherQuantity = await call({ action: "demoSign", profileId: "luiza", target }, visitorA.cookie);
const mismatch = await call({ action: "create", quantity: 2, profileId: "luiza", passkey: otherQuantity.data.proof }, visitorA.cookie);
assert.equal(mismatch.status, 401, "a proof for 1 share does not authorize 2");

const guardian = await call({ action: "demoSign", profileId: "guardian", target: { action: "redeem", id: crypto.randomUUID(), quantity: 1, toIdentity: "" } }, visitorB.cookie);
assert.equal(guardian.status, 200, "the trusted person's demo profile signs too");
const visitorBWallet = await call({ action: "switchProfile", profileId: "luiza" }, visitorB.cookie);
assert.equal(visitorBWallet.data.orders.length, 0, "visitor B does not see visitor A's order");

const named = await call({ action: "signIn", displayName: "Ana Teste" });
assert.equal(named.data.demoProfile, false);
const refused = await call({ action: "demoSign", profileId: "luiza", target }, named.cookie);
assert.equal(refused.status, 403, "a created wallet needs a real passkey");
console.log("Demo profiles: server-signed proof accepted, replay and mismatch refused, sessions isolated, created wallet refused.");
