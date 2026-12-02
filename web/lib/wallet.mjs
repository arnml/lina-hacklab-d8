import { randomUUID } from "node:crypto";
import { database } from "./db.mjs";
import { ORDER_STATE, TRANSITIONS } from "./orders.mjs";
import { issueOrderOnSepolia, sepoliaEnabled } from "./sepolia.mjs";

export const EMPTY_WALLET = Object.freeze({ signedIn: false, balance: 0, orders: [], redemptions: [] });

const total = rows => rows.reduce((sum, row) => sum + row.quantity, 0);

/**
 * Balance = registered orders minus redemptions. Pix received or waiting never adds to it.
 * `orders` lists purchases, newest first; orders from the retired "redeemed" state are left out.
 */
export async function getWallet(sessionId) {
  const sql = database();
  const [orders, redemptions] = await sql.transaction([
    sql`SELECT id, quantity, state, chain_tx_hash AS "chainTxHash" FROM lina_demo_orders
      WHERE session_id = ${sessionId}::uuid AND state <> 'redeemed' ORDER BY created_at DESC, id`,
    sql`SELECT id, quantity FROM lina_demo_redemptions
      WHERE session_id = ${sessionId}::uuid ORDER BY created_at DESC, id`,
  ]);
  const registered = orders.filter(order => order.state === ORDER_STATE.REGISTERED);
  return { signedIn: true, balance: total(registered) - total(redemptions), orders, redemptions };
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
  const paidEarlier = action === "pay" && order.state === ORDER_STATE.REGISTERED;
  if (alreadyApplied || paidEarlier) return { ok: true };
  return { ok: false, status: 409, error: "Etapa ainda indisponível." };
}

/** Confirms the Pix order only after its share issuance is complete. */
export async function registerOrder(sessionId, orderId) {
  const sql = database();
  const [order] = await sql`SELECT id, quantity, state, chain_tx_hash AS "chainTxHash"
    FROM lina_demo_orders WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid`;
  if (!order) return { ok: false, status: 404, error: "Pedido indisponível." };
  if (order.state === ORDER_STATE.REGISTERED) return { ok: true, chainTxHash: order.chainTxHash };
  if (order.state !== ORDER_STATE.PIX_RECEIVED) return { ok: false, status: 409, error: "Etapa ainda indisponível." };

  let chainTxHash = null;
  if (sepoliaEnabled()) chainTxHash = await issueOrderOnSepolia(orderId, order.quantity);
  const [updated] = await sql`UPDATE lina_demo_orders SET state = ${ORDER_STATE.REGISTERED}, chain_tx_hash = ${chainTxHash}
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND state = ${ORDER_STATE.PIX_RECEIVED}
    RETURNING chain_tx_hash AS "chainTxHash"`;
  if (updated) return { ok: true, chainTxHash: updated.chainTxHash };

  const [current] = await sql`SELECT state, chain_tx_hash AS "chainTxHash" FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid`;
  if (current?.state === ORDER_STATE.REGISTERED) return { ok: true, chainTxHash: current.chainTxHash };
  return { ok: false, status: 409, error: "O pedido mudou enquanto as cotas eram registradas. Tente consultar novamente." };
}

/**
 * Redeems `quantity` shares from the balance. `redemptionId` comes from the client and makes the
 * request idempotent: repeating it with the same quantity changes nothing. A per-session advisory
 * lock keeps two concurrent requests from spending the same shares twice.
 * Resolves to `{ ok: true }` or `{ ok: false, status, error }`.
 */
export async function redeemShares(sessionId, redemptionId, quantity) {
  const sql = database();
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text))`,
    sql`INSERT INTO lina_demo_redemptions (id, session_id, quantity)
      SELECT ${redemptionId}::uuid, ${sessionId}::uuid, ${quantity}::int
      WHERE (SELECT coalesce(sum(quantity), 0) FROM lina_demo_orders
               WHERE session_id = ${sessionId}::uuid AND state = 'registered')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions
               WHERE session_id = ${sessionId}::uuid) >= ${quantity}::int
      ON CONFLICT (id) DO NOTHING RETURNING id`,
  ]);
  if (inserted.length) return { ok: true };

  const [existing] = await sql`SELECT quantity FROM lina_demo_redemptions
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid`;
  if (!existing) return { ok: false, status: 409, error: "Você não tem cotas suficientes para esse resgate." };
  if (existing.quantity === quantity) return { ok: true };
  return { ok: false, status: 409, error: "Esse resgate já foi feito com outra quantidade." };
}
