import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createSigner, targetFor } from "./software-passkey.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);

const BASE_URL = process.env.LINA_TEST_URL ?? "http://localhost:3108";
const ENDPOINT = `${BASE_URL}/api/demo`;

/** Calls the demo API. A body makes it a POST; `cookie` identifies the session. */
async function request({ body, cookie, headers = {} }) {
  const response = await fetch(ENDPOINT, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

const stateOf = (result, orderId) => result.data.orders.find(order => order.id === orderId).state;

const startedAt = performance.now();

// Sign-in: web (cookie) and native (bearer token) clients.
const web = await request({ body: { action: "signIn" } });
assert.equal(web.status, 200);
assert.ok(web.cookie);

const native = await request({ body: { action: "signIn" }, headers: { "X-Lina-Client": "android" } });
assert.ok(native.data.sessionToken);
const nativeWallet = await request({ headers: { Authorization: `Bearer ${native.data.sessionToken}` } });
assert.equal(nativeWallet.data.signedIn, true);

const webUrl = new URL(BASE_URL);
const signer = createSigner({ call: async body => request({ body, cookie: web.cookie }), origin: webUrl.origin, rpID: webUrl.hostname });
// Purchases, transfers and redemptions carry the passkey signature of the device.
let profile = "luiza";
const act = async (action, extra) => {
  const body = { action, ...extra };
  if (action === "switchProfile") profile = extra.profileId;
  if (["create", "transfer", "redeem"].includes(action) && web.data.passkeyMode !== "off") {
    body.passkey = await signer.prove(profile, targetFor(body));
    // In the public registry a transfer/redemption is refused already when the challenge is built (e.g. no shares).
    if (body.passkey === null && signer.lastRefusal) return signer.lastRefusal;
  }
  return request({ body, cookie: web.cookie });
};

// Create: waiting for Pix, no balance, and no registration before payment.
const created = await act("create", { quantity: 2 });
assert.equal(created.status, 201);
const { orderId } = created.data;
assert.equal(created.data.balance, 0);
assert.equal(stateOf(created, orderId), "waiting_pix");
assert.equal((await act("register", { orderId })).status, 409);

// Pix received: still no balance; the same order is resumable after a reload.
const paid = await act("pay", { orderId });
assert.equal(paid.status, 200);
assert.equal(paid.data.balance, 0);
assert.equal(stateOf(paid, orderId), "pix_received");
const reopened = await request({ cookie: web.cookie });
assert.equal(reopened.data.orders[0].id, orderId);
assert.equal(reopened.data.balance, 0);

// Duplicate confirmation registers the shares once.
const duplicates = await Promise.all([act("register", { orderId }), act("register", { orderId })]);
if (process.env.LINA_CHAIN_MODE === "sepolia") {
  assert.ok(duplicates.every(result => result.status === 200 || result.status === 503));
  let resumed = duplicates.find(result => result.status === 200);
  for (let attempt = 0; !resumed && attempt < 6; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 1_000));
    const retry = await act("register", { orderId });
    if (retry.status === 200) resumed = retry;
    else assert.equal(retry.status, 503);
  }
  assert.equal(resumed.status, 200);
  assert.match(resumed.data.orders.find(order => order.id === orderId).chainTxHash, /^0x[0-9a-f]{64}$/i);
  assert.equal(resumed.data.balance, 2);
  assert.equal(stateOf(resumed, orderId), "registered");
} else {
  for (const result of duplicates) {
    assert.equal(result.status, 200);
    assert.equal(result.data.balance, 2);
    assert.equal(stateOf(result, orderId), "registered");
  }
}
const receiptSeconds = ((performance.now() - startedAt) / 1000).toFixed(2);

// Late repeat of "pay" is harmless. Demo profiles share this browser session and switch views.
assert.equal((await act("pay", { orderId })).data.balance, 2);
const switchProfile = async profileId => act("switchProfile", { profileId });
const guardian = await switchProfile("guardian");
assert.equal(guardian.data.profile.id, "guardian");
assert.equal(guardian.data.balance, 0);
const redeemFor = (redemptionId, quantity) => act("redeem", { redemptionId, quantity });
assert.equal((await redeemFor(randomUUID(), 1)).status, 409);

// Transfers settle immediately in simulation and show in both demo wallets.
await switchProfile("luiza");
const transferId = randomUUID();
const transferred = await act("transfer", { transferId, quantity: 1, toIdentity: "guardian" });
assert.equal(transferred.status, 200);
assert.equal(transferred.data.balance, 1);
assert.equal(transferred.data.transferId, transferId);
await switchProfile("guardian");
const guardianAfterTransfer = await request({ cookie: web.cookie });
assert.equal(guardianAfterTransfer.data.balance, 1);
assert.equal(guardianAfterTransfer.data.transfers[0].id, transferId);

// Redeem any quantity: a partial redeem leaves the rest of the balance, and the purchase stays listed.
const firstRedeem = randomUUID();
await switchProfile("luiza");
const partial = await redeemFor(firstRedeem, 1);
assert.equal(partial.status, 200);
assert.equal(partial.data.balance, 0);
assert.equal(partial.data.redemptionId, firstRedeem);
assert.deepEqual(partial.data.redemptions.map(({ id, quantity, state }) => ({ id, quantity, state })), [{ id: firstRedeem, quantity: 1, state: "locked" }]);
assert.equal(stateOf(partial, orderId), "registered");
for (let i = 0; i < 3; i++) assert.equal((await request({ body: { action: "continueRedemption", redemptionId: firstRedeem }, cookie: web.cookie })).status, 200);
assert.equal((await request({ cookie: web.cookie })).data.redemptions[0].state, "finalized");

// Repeating the same redemption changes nothing; reusing its id with another quantity is refused.
assert.equal((await redeemFor(firstRedeem, 1)).data.balance, 0);
assert.equal((await redeemFor(firstRedeem, 2)).status, 409);

// More than the balance is refused, and the legacy order-based redeem no longer exists.
assert.equal((await redeemFor(randomUUID(), 2)).status, 409);
assert.equal((await act("redeem", { orderId })).status, 400);
assert.equal((await act("redeem", { redemptionId: randomUUID(), quantity: 0 })).status, 400);
assert.equal((await act("redeem", { redemptionId: randomUUID(), quantity: 1.5 })).status, 400);

// Two concurrent redemptions of the guardian's last share: exactly one succeeds.
await switchProfile("guardian");
const racing = await Promise.all([redeemFor(randomUUID(), 1), redeemFor(randomUUID(), 1)]);
assert.deepEqual(racing.map(result => result.status).sort(), [200, 409]);
const guardianWinner = racing.find(result => result.status === 200).data.redemptionId;
for (let i = 0; i < 3; i++) assert.equal((await act("continueRedemption", { redemptionId: guardianWinner })).status, 200);
const final = await request({ cookie: web.cookie });
assert.equal(final.data.balance, 0);
assert.equal(final.data.redemptions.length, 1);

console.log(`Neon E2E: login → Pix → retomada → registro/recibo aprovado (${receiptSeconds} s de teste HTTP).`);
console.log("Saldo 0 antes do registro, saldo 2 depois de requisições duplicadas e perfis demonstrativos aprovados.");
console.log("Resgate parcial, repetição com o mesmo id, saldo insuficiente e resgates simultâneos aprovados.");
