// Pix confirmation by webhook, as a PSP would send it.
// Banco Aurora (fictitious) settles the payment and POSTs a signed `pix.received` event to /api/pix/webhook.
// The webhook is the only path that moves an order from "Pix aguardando" to "Pix recebido":
//   - the signature is HMAC-SHA256 over `${timestamp}.${rawBody}`, checked in constant time, valid for 5 minutes;
//   - the amount must match the order and the order must not be expired;
//   - the same payment (endToEndId) replayed any number of times, or concurrently, applies once:
//     the state change is one conditional UPDATE and the receipt is stored under a dedupe key.
// Shares are issued later, once per order, by registerOrder; a repeated webhook can never issue twice.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { appendAudit, auditSafe } from "./audit.mjs";
import { database } from "./db.mjs";
import { ORDER_STATE, SHARE_PRICE_BRL } from "./orders.mjs";
import { pixTxid } from "./pix.mjs";

export const PIX_SIGNATURE_HEADER = "x-aurora-signature";
const MAX_SKEW_MS = 5 * 60 * 1000;
const ORDER_TTL_MS = 60 * 60 * 1000;
const sha256 = text => createHash("sha256").update(text, "utf8").digest("hex");

/**
 * Shared secret between Banco Aurora and Lina. Without PIX_WEBHOOK_SECRET it is derived one-way from a server-only
 * secret that already exists (the issuer key, else the database URL), so the demo needs no extra configuration.
 */
export function webhookSecret(env = process.env) {
  if (env.PIX_WEBHOOK_SECRET) return env.PIX_WEBHOOK_SECRET;
  const base = env.LINA_ISSUER_PRIVATE_KEY ?? env.DATABASE_URL ?? env.DATABASE_URL_POOLED;
  if (!base) throw new Error("PIX_WEBHOOK_SECRET ausente.");
  return createHmac("sha256", base).update("lina-pix-webhook").digest("hex");
}

export function signPixPayload(rawBody, { secret = webhookSecret(), timestamp = Date.now() } = {}) {
  const signature = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

/** Constant-time check of `t=<ms>,v1=<hex>` over the raw body. */
export function verifyPixSignature(rawBody, header, { secret = webhookSecret(), now = Date.now() } = {}) {
  const parts = Object.fromEntries(String(header ?? "").split(",").map(part => part.trim().split("=", 2)));
  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || !/^[0-9a-f]{64}$/.test(parts.v1 ?? "")) return false;
  if (Math.abs(now - timestamp) > MAX_SKEW_MS) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex"), "hex");
  return timingSafeEqual(expected, Buffer.from(parts.v1, "hex"));
}

/** Banco Aurora's identifier for the payment of one order: the same payment always has the same id. */
export const endToEndIdFor = orderId => `E00000000${sha256(`aurora:${orderId}`).slice(0, 23).toUpperCase()}`;

/** The event Banco Aurora sends after the payment of `order` settles. */
export function pixReceivedEvent(order) {
  return {
    type: "pix.received",
    endToEndId: endToEndIdFor(order.id),
    txid: pixTxid(order.id),
    orderId: order.id,
    amountBrl: Number(order.quantity) * SHARE_PRICE_BRL,
    payer: "Banco Aurora (fictício)",
    paidAt: new Date().toISOString(),
  };
}

const isUuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/**
 * Applies a verified `pix.received` event. Idempotent by endToEndId and by order.
 * Resolves to `{ status, body }`: 200 applied/duplicate, 404 unknown order, 409 wrong amount/payment, 410 expired, 400 malformed.
 */
export async function applyPixEvent(event) {
  if (event?.type !== "pix.received" || !isUuid(event.orderId) || typeof event.endToEndId !== "string" || !Number.isFinite(event.amountBrl)) {
    return { status: 400, body: { error: "Evento Pix inválido." } };
  }
  const sql = database();
  const [order] = await sql`SELECT id, session_id AS "sessionId", identity_id AS "identityId", quantity, state, created_at AS "createdAt"
    FROM lina_demo_orders WHERE id = ${event.orderId}::uuid`;
  if (!order) return { status: 404, body: { error: "Pedido indisponível." } };
  if (event.txid !== pixTxid(order.id) || event.endToEndId !== endToEndIdFor(order.id)) {
    return { status: 409, body: { error: "Pagamento não corresponde ao pedido." } };
  }
  if (Math.abs(event.amountBrl - Number(order.quantity) * SHARE_PRICE_BRL) > 0.001) {
    return { status: 409, body: { error: "Valor do Pix diferente do pedido." } };
  }

  const [updated] = await sql`UPDATE lina_demo_orders SET state = ${ORDER_STATE.PIX_RECEIVED}
    WHERE id = ${order.id}::uuid AND state = ${ORDER_STATE.WAITING_PIX} AND created_at > now() - interval '1 hour' RETURNING id`;
  const receipt = { subjectType: "order", subjectId: order.id, sessionId: order.sessionId, identityId: order.identityId };
  if (updated) {
    await appendAudit({ ...receipt, eventType: "pix_webhook", dedupeKey: `pix-webhook:${event.endToEndId}`,
      data: { endToEndId: event.endToEndId, txid: event.txid, amountBrl: event.amountBrl, paidAt: event.paidAt } }).catch(() => null);
    await auditSafe({ ...receipt, eventType: "pix_received", dedupeKey: `pix:${order.id}` });
    return { status: 200, body: { result: "applied", orderId: order.id } };
  }

  // Not applied now: either an earlier delivery of this payment already applied it, or the order cannot be paid.
  const [current] = await sql`SELECT state FROM lina_demo_orders WHERE id = ${order.id}::uuid`;
  if (current.state === ORDER_STATE.PIX_RECEIVED || current.state === ORDER_STATE.REGISTERED) {
    return { status: 200, body: { result: "duplicate", orderId: order.id } };
  }
  if (Date.now() - new Date(order.createdAt).getTime() > ORDER_TTL_MS) {
    return { status: 410, body: { error: "Pedido Pix expirado. Gere outro para continuar." } };
  }
  return { status: 409, body: { error: "Etapa ainda indisponível." } };
}

/** Verifies the signature of a raw webhook delivery and applies it. */
export async function receivePixWebhook(rawBody, signatureHeader) {
  let valid = false;
  try { valid = verifyPixSignature(rawBody, signatureHeader); } catch { valid = false; }
  if (!valid) return { status: 401, body: { error: "Assinatura do webhook inválida." } };
  let event;
  try { event = JSON.parse(rawBody); } catch { return { status: 400, body: { error: "Evento Pix inválido." } }; }
  return applyPixEvent(event);
}

/**
 * Banco Aurora pays an order from the user's session: it builds the signed event and delivers it to the webhook
 * over HTTP, like a PSP. If the HTTP delivery cannot reach the webhook, the same signed delivery is retried in process.
 */
export async function payWithBancoAurora({ sessionId, identityId, orderId, origin }) {
  const sql = database();
  const [order] = await sql`SELECT id, quantity FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!order) return { ok: false, status: 404, error: "Pedido indisponível." };

  const rawBody = JSON.stringify(pixReceivedEvent(order));
  const signature = signPixPayload(rawBody);
  let delivered = null;
  if (origin) {
    try {
      const response = await fetch(`${origin}/api/pix/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", [PIX_SIGNATURE_HEADER]: signature },
        body: rawBody,
        signal: AbortSignal.timeout(8000),
      });
      const body = await response.json().catch(() => null);
      if (body && response.status !== 401 && response.status < 500) delivered = { status: response.status, body };
    } catch { delivered = null; }
  }
  delivered ??= await receivePixWebhook(rawBody, signature);
  return delivered.status === 200 ? { ok: true } : { ok: false, status: delivered.status, error: delivered.body.error };
}
