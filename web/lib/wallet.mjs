import { randomUUID } from "node:crypto";
import { database } from "./db.mjs";
import { ORDER_STATE, TRANSITIONS } from "./orders.mjs";

export const EMPTY_WALLET = Object.freeze({ signedIn: false, balance: 0, orders: [] });

/** Balance counts registered orders only; Pix received or waiting never adds to it. */
export async function getWallet(sessionId) {
  const sql = database();
  const orders = await sql`SELECT id, quantity, state FROM lina_demo_orders
    WHERE session_id = ${sessionId}::uuid ORDER BY created_at DESC, id`;
  const balance = orders
    .filter(order => order.state === ORDER_STATE.REGISTERED)
    .reduce((sum, order) => sum + order.quantity, 0);
  return { signedIn: true, balance, orders };
}

export async function createOrder(sessionId, quantity) {
  const sql = database();
  const id = randomUUID();
  await sql`INSERT INTO lina_demo_orders (id, session_id, quantity, state)
    VALUES (${id}::uuid, ${sessionId}::uuid, ${quantity}, ${ORDER_STATE.WAITING_PIX})`;
  return id;
}

/**
 * Moves an order to the next state in a single conditional UPDATE, so duplicate
 * or concurrent requests issue at most one transition.
 * Resolves to `{ ok: true }` or `{ ok: false, status, error }`.
 */
export async function advanceOrder(sessionId, orderId, action) {
  const sql = database();
  const [from, to] = TRANSITIONS[action];
  const [updated] = await sql`UPDATE lina_demo_orders SET state = ${to}
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND state = ${from} RETURNING id`;
  if (updated) return { ok: true };

  const [order] = await sql`SELECT state FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid`;
  if (!order) return { ok: false, status: 404, error: "Pedido indisponível." };

  // A repeated request is idempotent: the order is already where this action leads.
  // Paying an order that has moved further along is also harmless.
  const alreadyApplied = order.state === to;
  const paidEarlier = action === "pay" && [ORDER_STATE.REGISTERED, ORDER_STATE.REDEEMED].includes(order.state);
  if (alreadyApplied || paidEarlier) return { ok: true };
  return { ok: false, status: 409, error: "Etapa ainda indisponível." };
}
