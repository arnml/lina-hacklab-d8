// Sepolia-only proof: each profile has its own on-chain wallet; a transfer moves shares between them
// once even when confirmed twice; a redemption burns shares from the sender's wallet once.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createPublicClient, http, parseUnits } from "viem";
import { sepolia } from "viem/chains";
import { createSigner, targetFor } from "./software-passkey.mjs";
import { chainV2Enabled, v2 } from "../lib/chain-v2.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
assert.equal(process.env.LINA_CHAIN_MODE, "sepolia", "Rode com LINA_CHAIN_MODE=sepolia.");
const ENDPOINT = `${process.env.LINA_TEST_URL ?? "http://localhost:3108"}/api/demo`;
const chain = createPublicClient({ chain: sepolia, transport: http(process.env.LINA_SEPOLIA_RPC_URL) });
const read = (functionName, args = []) => chain.readContract({
  // v2 (default in Sepolia mode): shares live in LinaShareV2 at each profile's LinaAccount.
  address: chainV2Enabled() ? v2().token : process.env.LINA_SHARE_CONTRACT_ADDRESS,
  abi: [
    { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
    { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  ],
  functionName, args,
});
const shares = value => parseUnits(String(value), 18);

let cookie;
let profile = "luiza";
const SIGNED = new Set(["create", "transfer", "redeem"]);
const base = new URL(ENDPOINT);
// Purchases, transfers and redemptions carry the passkey signature of the current profile.
const signer = createSigner({ call: body => rawCall(body), origin: base.origin, rpID: base.hostname });
async function call(body) {
  if (body && SIGNED.has(body.action) && !body.passkey && process.env.LINA_PASSKEY_MODE !== "off") body = { ...body, passkey: await signer.prove(profile, targetFor(body)) };
  if (body?.action === "switchProfile") profile = body.profileId;
  return rawCall(body);
}
async function rawCall(body) {
  const response = await fetch(ENDPOINT, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  return { status: response.status, data: await response.json() };
}
const until = async (body, ok) => { for (let i = 0; i < 12; i++) { const r = await call(body); if (ok(r)) return r; await new Promise(r2 => setTimeout(r2, 2000)); } throw new Error("sem progresso"); };

await call({ action: "signIn" });
const created = await call({ action: "create", quantity: 2 });
const { orderId } = created.data;
await call({ action: "pay", orderId });
const registered = await until({ action: "register", orderId }, r => r.status === 200);
const luizaWallet = registered.data.chainAddress;
assert.match(luizaWallet, /^0x[0-9a-fA-F]{40}$/);
assert.equal(await read("balanceOf", [luizaWallet]), shares(2), "a compra deve emitir para a carteira da Luiza");

// Transfer 1 share to the guardian; two concurrent confirmations move it once.
const transferId = randomUUID();
const send = () => call({ action: "transfer", transferId, quantity: 1, toIdentity: "guardian" });
const racing = await Promise.all([send(), send()]);
assert.ok(racing.every(r => r.status === 200 || r.status === 503 || r.status === 409), JSON.stringify(racing.map(r => [r.status, r.data?.code, r.data?.error])));
const settled = racing.find(r => r.status === 200) ?? await until({ action: "transfer", transferId, quantity: 1, toIdentity: "guardian" }, r => r.status === 200);
const transfer = settled.data.transfers.find(item => item.id === transferId);
assert.match(transfer.chainTxHash, /^0x[0-9a-f]{64}$/i);
assert.equal(await read("balanceOf", [luizaWallet]), shares(1));
const guardian = await call({ action: "switchProfile", profileId: "guardian" }).then(() => call(undefined));
assert.equal(guardian.data.balance, 1);
assert.notEqual(guardian.data.chainAddress, luizaWallet);
assert.equal(await read("balanceOf", [guardian.data.chainAddress]), shares(1), "a carteira da pessoa de confiança deve receber a cota");

// Luiza redeems her last share: one burn, and the supply falls by exactly one share.
await call({ action: "switchProfile", profileId: "luiza" });
const supplyBefore = await read("totalSupply");
const redemptionId = randomUUID();
assert.equal((await call({ action: "redeem", redemptionId, quantity: 1 })).status, 200);
assert.equal((await call({ action: "continueRedemption", redemptionId })).data.redemptions[0].state, "verified");
const racingBurns = await Promise.all([call({ action: "continueRedemption", redemptionId }), call({ action: "continueRedemption", redemptionId })]);
assert.ok(racingBurns.every(r => r.status === 200 || r.status === 503));
const done = await until({ action: "continueRedemption", redemptionId }, r => r.status === 200 && ["pix_credited", "finalized"].includes(r.data.redemptions[0].state));
const burnTxHash = done.data.redemptions[0].burnTxHash;
assert.match(burnTxHash, /^0x[0-9a-f]{64}$/i);
assert.equal(await read("totalSupply"), supplyBefore - shares(1));
assert.equal(await read("balanceOf", [luizaWallet]), 0n);

console.log(JSON.stringify({ ok: true, luizaWallet, guardianWallet: guardian.data.chainAddress, transferTxHash: transfer.chainTxHash, burnTxHash }, null, 2));
