// Sepolia-only proof: buy 1 share, redeem it, and show one on-chain burn even with duplicate confirmations.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createPublicClient, http, parseUnits } from "viem";
import { sepolia } from "viem/chains";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
assert.equal(process.env.LINA_CHAIN_MODE, "sepolia", "Rode com LINA_CHAIN_MODE=sepolia.");
const ENDPOINT = `${process.env.LINA_TEST_URL ?? "http://localhost:3108"}/api/demo`;
const chain = createPublicClient({ chain: sepolia, transport: http(process.env.LINA_SEPOLIA_RPC_URL) });
const supply = () => chain.readContract({ address: process.env.LINA_SHARE_CONTRACT_ADDRESS, abi: [{ type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }], functionName: "totalSupply" });

let cookie;
async function call(body) {
  const response = await fetch(ENDPOINT, { method: body ? "POST" : "GET", headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  return { status: response.status, data: await response.json() };
}
const until = async (body, ok) => { for (let i = 0; i < 12; i++) { const r = await call(body); if (ok(r)) return r; await new Promise(r2 => setTimeout(r2, 2000)); } throw new Error("sem progresso"); };

await call({ action: "signIn" });
const { data: { orderId } } = await call({ action: "create", quantity: 1 });
await call({ action: "pay", orderId });
await until({ action: "register", orderId }, r => r.status === 200);
const afterMint = await supply();

const redemptionId = randomUUID();
assert.equal((await call({ action: "redeem", redemptionId, quantity: 1 })).status, 200);
assert.equal((await call({ action: "continueRedemption", redemptionId })).data.redemptions[0].state, "verified");
// Two concurrent continues must burn once.
const racing = await Promise.all([call({ action: "continueRedemption", redemptionId }), call({ action: "continueRedemption", redemptionId })]);
assert.ok(racing.every(r => r.status === 200 || r.status === 503));
const credited = await until({ action: "continueRedemption", redemptionId }, r => r.status === 200 && ["pix_credited", "finalized"].includes(r.data.redemptions[0].state));
const redemption = credited.data.redemptions[0];
assert.match(redemption.burnTxHash, /^0x[0-9a-f]{64}$/i);
assert.equal(await supply(), afterMint - parseUnits("1", 18), "o supply deve cair exatamente uma cota");
console.log(JSON.stringify({ ok: true, state: redemption.state, burnTxHash: redemption.burnTxHash, supplyBefore: afterMint.toString(), supplyAfter: (await supply()).toString() }, null, 2));
