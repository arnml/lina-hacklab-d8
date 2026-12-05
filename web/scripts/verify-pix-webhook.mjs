// Proves the Pix webhook: only a valid Banco Aurora signature confirms a Pix, a wrong amount is refused,
// and the same payment delivered many times (in sequence and concurrently) confirms once and issues once.
// Usage: LINA_TEST_URL=https://lina.arnoldmoya.com node scripts/verify-pix-webhook.mjs
// (needs the same server secret as the deployment: PIX_WEBHOOK_SECRET or the issuer key in .env.local)
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createSigner, targetFor } from "./software-passkey.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const { PIX_SIGNATURE_HEADER, pixReceivedEvent, signPixPayload } = await import("../lib/pix-webhook.mjs");

const BASE_URL = process.env.LINA_TEST_URL ?? "http://localhost:3108";
const WEBHOOK = `${BASE_URL}/api/pix/webhook`;

async function api({ body, cookie }) {
  const response = await fetch(`${BASE_URL}/api/demo`, {
    method: body ? "POST" : "GET",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

async function deliver(event, { signature, rawBody = JSON.stringify(event) } = {}) {
  const response = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json", [PIX_SIGNATURE_HEADER]: signature ?? signPixPayload(rawBody) },
    body: rawBody,
  });
  return { status: response.status, data: await response.json() };
}

const check = (label, fn) => fn().then(() => console.log(`ok  ${label}`));

const web = await api({ body: { action: "signIn" } });
assert.equal(web.status, 200);
const url = new URL(BASE_URL);
const signer = createSigner({ call: async body => api({ body, cookie: web.cookie }), origin: url.origin, rpID: url.hostname });
const act = async (action, extra) => {
  const body = { action, ...extra };
  if (action === "create" && web.data.passkeyMode !== "off") body.passkey = await signer.prove("luiza", targetFor(body));
  return api({ body, cookie: web.cookie });
};
const stateOf = async orderId => (await api({ cookie: web.cookie })).data.orders.find(order => order.id === orderId);

const created = await act("create", { quantity: 1 });
assert.equal(created.status, 201);
const { orderId } = created.data;
const event = pixReceivedEvent({ id: orderId, quantity: 1 });

await check("sem assinatura: 401, Pix continua aguardando", async () => {
  assert.equal((await deliver(event, { signature: "" })).status, 401);
  assert.equal((await stateOf(orderId)).state, "waiting_pix");
});
await check("assinatura com outro segredo: 401", async () => {
  const rawBody = JSON.stringify(event);
  assert.equal((await deliver(event, { rawBody, signature: signPixPayload(rawBody, { secret: "outro-segredo" }) })).status, 401);
});
await check("corpo alterado depois de assinado: 401", async () => {
  const signature = signPixPayload(JSON.stringify(event));
  assert.equal((await deliver(event, { rawBody: JSON.stringify({ ...event, amountBrl: 1 }), signature })).status, 401);
});
await check("assinatura vencida (10 min): 401", async () => {
  const rawBody = JSON.stringify(event);
  assert.equal((await deliver(event, { rawBody, signature: signPixPayload(rawBody, { timestamp: Date.now() - 10 * 60_000 }) })).status, 401);
});
await check("valor diferente do pedido, bem assinado: 409", async () => {
  assert.equal((await deliver({ ...event, amountBrl: event.amountBrl + 1 })).status, 409);
  assert.equal((await stateOf(orderId)).state, "waiting_pix");
});
await check("webhook válido entregue 6 vezes ao mesmo tempo: aplica 1, os outros 5 são duplicados", async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => deliver(event)));
  assert.ok(results.every(result => result.status === 200));
  assert.equal(results.filter(result => result.data.result === "applied").length, 1);
  assert.equal(results.filter(result => result.data.result === "duplicate").length, 5);
  const order = await stateOf(orderId);
  assert.equal(order.state, "pix_received");
  assert.equal((await api({ cookie: web.cookie })).data.balance, 0);
});
await check("registro emite uma vez; webhook repetido depois não emite de novo", async () => {
  let registered;
  for (let attempt = 0; attempt < 10 && registered?.status !== 200; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 2_000));
    registered = await act("register", { orderId });
  }
  assert.equal(registered.status, 200);
  assert.equal(registered.data.balance, 1);
  const again = await deliver(event);
  assert.equal(again.status, 200);
  assert.equal(again.data.result, "duplicate");
  const wallet = (await api({ cookie: web.cookie })).data;
  assert.equal(wallet.balance, 1);
  assert.equal(wallet.orders.find(order => order.id === orderId).state, "registered");
});
await check("botão Pagar do Banco Aurora passa pelo webhook", async () => {
  const second = await act("create", { quantity: 1 });
  assert.equal(second.status, 201);
  const paid = await act("pay", { orderId: second.data.orderId });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.orders.find(order => order.id === second.data.orderId).state, "pix_received");
  const replay = await deliver(pixReceivedEvent({ id: second.data.orderId, quantity: 1 }));
  assert.equal(replay.data.result, "duplicate");
});

console.log(`\nWebhook Pix verificado em ${BASE_URL}`);
