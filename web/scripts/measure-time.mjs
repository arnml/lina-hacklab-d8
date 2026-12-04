// Times the demo journey from sign-in to receipt (shares registered on Sepolia) against a running API.
// A software passkey signs the purchase, so the number excludes the seconds a person needs for the fingerprint.
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createSigner, targetFor } from "./software-passkey.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const BASE_URL = process.env.LINA_TEST_URL ?? "http://localhost:3108";
const RUNS = Number(process.env.LINA_TIMING_RUNS ?? 3);
const url = new URL(BASE_URL);

async function run() {
  let cookie;
  const call = async body => {
    const response = await fetch(`${BASE_URL}/api/demo`, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, data: await response.json() };
  };
  const signer = createSigner({ call, origin: url.origin, rpID: url.hostname });
  const marks = {};
  const t0 = performance.now();
  const lap = name => { marks[name] = (performance.now() - t0) / 1000; };
  await call({ action: "signIn", profileId: "luiza" }); lap("login");
  const body = { action: "create", quantity: 1 };
  const created = await call({ ...body, passkey: await signer.prove("luiza", targetFor(body)) });
  if (created.status !== 201) throw new Error(`create ${created.status}`);
  const orderId = created.data.orderId; lap("pedido_e_pix");
  await call({ action: "pay", orderId }); lap("pix_recebido");
  let registered;
  for (let i = 0; i < 20 && registered?.status !== 200; i++) { registered = await call({ action: "register", orderId }); if (registered.status !== 200) await new Promise(r => setTimeout(r, 1000)); }
  if (registered?.status !== 200) throw new Error("registro não concluiu");
  lap("recibo");
  return marks;
}

const results = [];
for (let i = 0; i < RUNS; i++) { const m = await run(); results.push(m); console.log(`execução ${i + 1}:`, Object.entries(m).map(([k, v]) => `${k} ${v.toFixed(1)}s`).join(" · ")); }
const totals = results.map(m => m.recibo).sort((a, b) => a - b);
console.log(`login → recibo: mínimo ${totals[0].toFixed(1)}s · mediana ${totals[Math.floor(totals.length / 2)].toFixed(1)}s · máximo ${totals.at(-1).toFixed(1)}s (${RUNS} execuções, ${BASE_URL}, modo ${process.env.LINA_CHAIN_MODE ?? "?"})`);
