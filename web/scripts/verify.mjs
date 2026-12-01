import assert from "node:assert/strict";

const base = process.env.LINA_TEST_URL ?? "http://localhost:3108";

async function request(body, cookie) {
  const response = await fetch(`${base}/api/demo`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json();
  return { status: response.status, data: json, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

const timer = performance.now();
const signed = await request({ action: "signIn" });
assert.equal(signed.status, 200);
assert.ok(signed.cookie);
const native = await fetch(`${base}/api/demo`, { method: "POST", headers: { "Content-Type": "application/json", "X-Lina-Client": "android" }, body: JSON.stringify({ action: "signIn" }) }).then(response => response.json());
assert.ok(native.sessionToken);
const nativeWallet = await fetch(`${base}/api/demo`, { headers: { Authorization: `Bearer ${native.sessionToken}` } }).then(response => response.json());
assert.equal(nativeWallet.signedIn, true);
const act = (action, extra) => request({ action, ...extra }, signed.cookie);
const ordered = await act("create", { quantity: 2 });
assert.equal(ordered.status, 201);
const { orderId } = ordered.data;
assert.equal(ordered.data.balance, 0);
assert.equal(ordered.data.orders.find(order => order.id === orderId).state, "waiting_pix");
assert.equal((await act("register", { orderId })).status, 409);
const paid = await act("pay", { orderId });
assert.equal(paid.status, 200);
assert.equal(paid.data.balance, 0);
assert.equal(paid.data.orders.find(order => order.id === orderId).state, "pix_received");
const reopened = await request(null, signed.cookie);
assert.equal(reopened.data.orders[0].id, orderId);
assert.equal(reopened.data.balance, 0);
const duplicateCalls = await Promise.all([act("register", { orderId }), act("register", { orderId })]);
for (const result of duplicateCalls) {
  assert.equal(result.status, 200);
  assert.equal(result.data.balance, 2);
  assert.equal(result.data.orders.find(order => order.id === orderId).state, "registered");
}
const receiptElapsed = ((performance.now() - timer) / 1000).toFixed(2);
assert.equal((await act("pay", { orderId })).data.balance, 2);
const another = await request({ action: "signIn" });
assert.equal(another.data.orders.length, 0);
assert.equal((await request({ action: "redeem", orderId }, another.cookie)).status, 404);
assert.equal((await act("redeem", { orderId })).data.balance, 0);
console.log(`Neon E2E: login → Pix → retomada → registro/recibo aprovado (${receiptElapsed} s de teste HTTP).`);
console.log("Saldo 0 antes do registro, saldo 2 depois de requisições duplicadas, sessão isolada e resgate simulado aprovados.");
