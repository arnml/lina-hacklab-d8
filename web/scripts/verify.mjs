import assert from "node:assert/strict";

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

const act = (action, extra) => request({ body: { action, ...extra }, cookie: web.cookie });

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
for (const result of duplicates) {
  assert.equal(result.status, 200);
  assert.equal(result.data.balance, 2);
  assert.equal(stateOf(result, orderId), "registered");
}
const receiptSeconds = ((performance.now() - startedAt) / 1000).toFixed(2);

// Late repeat of "pay" is harmless; sessions are isolated; redeem clears the balance.
assert.equal((await act("pay", { orderId })).data.balance, 2);
const other = await request({ body: { action: "signIn" } });
assert.equal(other.data.orders.length, 0);
assert.equal((await request({ body: { action: "redeem", orderId }, cookie: other.cookie })).status, 404);
assert.equal((await act("redeem", { orderId })).data.balance, 0);

console.log(`Neon E2E: login → Pix → retomada → registro/recibo aprovado (${receiptSeconds} s de teste HTTP).`);
console.log("Saldo 0 antes do registro, saldo 2 depois de requisições duplicadas, sessão isolada e resgate simulado aprovados.");
