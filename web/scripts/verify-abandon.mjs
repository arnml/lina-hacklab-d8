import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createSigner, targetFor } from "./software-passkey.mjs";

// Closing the app while "Consultando o registro" is open: the client drops the request, the server keeps
// the order, and asking again resumes the same order with one registration and no new Pix.

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);

const BASE_URL = process.env.LINA_TEST_URL ?? "http://localhost:3108";
const ENDPOINT = `${BASE_URL}/api/demo`;
const onChain = process.env.LINA_CHAIN_MODE === "sepolia";

async function request({ body, cookie, signal }) {
  const response = await fetch(ENDPOINT, {
    method: body ? "POST" : "GET",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal,
  });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

const web = await request({ body: { action: "signIn" } });
assert.equal(web.status, 200);
const url = new URL(BASE_URL);
const signer = createSigner({ call: async body => request({ body, cookie: web.cookie }), origin: url.origin, rpID: url.hostname });

const created = { body: { action: "create", quantity: 1 } };
if (web.data.passkeyMode !== "off") created.body.passkey = await signer.prove("luiza", targetFor(created.body));
const order = await request({ ...created, cookie: web.cookie });
assert.equal(order.status, 201);
const { orderId } = order.data;
assert.equal((await request({ body: { action: "pay", orderId }, cookie: web.cookie })).status, 200);

// The person closes the app: the client aborts the registration request right after sending it.
const closed = new AbortController();
const abandoned = request({ body: { action: "register", orderId }, cookie: web.cookie, signal: closed.signal }).catch(failure => failure);
closed.abort();
assert.equal((await abandoned).name, "AbortError");

// Coming back later: the order is still there, never paid twice, and never registered more than once.
const returned = await request({ cookie: web.cookie });
assert.equal(returned.data.signedIn, true);
const kept = returned.data.orders.filter(item => item.id === orderId);
assert.equal(kept.length, 1);
assert.ok(["pix_received", "registered"].includes(kept[0].state));
assert.ok(returned.data.balance === 0 || returned.data.balance === 1);

// "Consultar registro" resumes the same order. On Sepolia the network may still be confirming (503).
let resumed;
for (let attempt = 0; attempt < (onChain ? 8 : 1); attempt++) {
  const retry = await request({ body: { action: "register", orderId }, cookie: web.cookie });
  if (retry.status === 200) { resumed = retry; break; }
  assert.equal(retry.status, 503);
  await new Promise(resolve => setTimeout(resolve, 1_000));
}
assert.ok(resumed, "o registro deveria ser retomado");
assert.equal(resumed.data.balance, 1);
assert.equal(resumed.data.orders.filter(item => item.id === orderId).length, 1);
assert.equal(resumed.data.orders.find(item => item.id === orderId).state, "registered");

// Asking again after the receipt changes nothing.
const again = await request({ body: { action: "register", orderId }, cookie: web.cookie });
assert.equal(again.status, 200);
assert.equal(again.data.balance, 1);

console.log("Neon E2E: app fechado em Consultando o registro → voltar → mesmo pedido retomado, uma única emissão, sem novo Pix.");
