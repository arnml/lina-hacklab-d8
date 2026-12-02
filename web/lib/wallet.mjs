import { randomUUID } from "node:crypto";
import { database } from "./db.mjs";
import { ORDER_STATE, TRANSITIONS } from "./orders.mjs";
import { getSepoliaRemainingSupply, issueOrderOnSepolia, sepoliaEnabled } from "./sepolia.mjs";

export const EMPTY_WALLET = Object.freeze({ signedIn: false, balance: 0, orders: [], redemptions: [] });

const total = rows => rows.reduce((sum, row) => sum + row.quantity, 0);
const MAX_ORDERS_PER_SESSION = 5;

async function acquireIssuerLock(sql) {
  const lockToken = randomUUID();
  const [lock] = await sql`UPDATE lina_demo_chain_issuer_lock
    SET lock_token = ${lockToken}::uuid, locked_until = now() + interval '90 seconds'
    WHERE id = 1 AND (lock_token IS NULL OR locked_until < now()) RETURNING id`;
  return lock ? lockToken : null;
}

async function releaseIssuerLock(sql, lockToken) {
  if (lockToken) await sql`UPDATE lina_demo_chain_issuer_lock SET lock_token = NULL, locked_until = NULL
    WHERE id = 1 AND lock_token = ${lockToken}::uuid`;
}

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
  let useSepolia;
  try { useSepolia = sepoliaEnabled(); } catch {
    return { ok: false, status: 503, error: "A configuração de emissão está inválida. Consulte o suporte da demonstração." };
  }
  const lockToken = useSepolia ? await acquireIssuerLock(sql) : null;
  if (useSepolia && !lockToken) return { ok: false, status: 503, error: "O registro de outra compra está em andamento. Aguarde e tente novamente." };
  try {
    if (useSepolia) {
      let remainingSupply;
      try { remainingSupply = await getSepoliaRemainingSupply(); } catch {
        return { ok: false, status: 503, error: "Não foi possível consultar a rede. Tente gerar o Pix novamente." };
      }
      const [reserved] = await sql`SELECT coalesce(sum(quantity), 0)::bigint AS quantity FROM lina_demo_orders
        WHERE state = ${ORDER_STATE.PIX_RECEIVED}
          OR (state = ${ORDER_STATE.WAITING_PIX} AND created_at > now() - interval '1 hour')`;
      if (remainingSupply < (BigInt(reserved.quantity) + BigInt(quantity)) * 10n ** 18n) {
        return { ok: false, status: 410, error: "A demonstração chegou ao limite de cotas disponíveis. Não gere um Pix para este investimento." };
      }
    }
    const [, inserted] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text))`,
      sql`INSERT INTO lina_demo_orders (id, session_id, quantity, state)
        SELECT ${id}::uuid, ${sessionId}::uuid, ${quantity}, ${ORDER_STATE.WAITING_PIX}
        WHERE (SELECT count(*) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid
          AND (state <> ${ORDER_STATE.WAITING_PIX} OR created_at > now() - interval '1 hour')) < ${MAX_ORDERS_PER_SESSION}
        RETURNING id`,
    ]);
    if (!inserted.length) return { ok: false, status: 429, error: "Esta sessão já atingiu o limite de 5 pedidos ativos de demonstração." };
    return id;
  } finally {
    await releaseIssuerLock(sql, lockToken);
  }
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
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND state = ${from}
      AND (${action} <> 'pay' OR created_at > now() - interval '1 hour') RETURNING id`;
  if (updated) return { ok: true };

  const [order] = await sql`SELECT state, created_at AS "createdAt" FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid`;
  if (!order) return { ok: false, status: 404, error: "Pedido indisponível." };
  if (action === "pay" && order.state === ORDER_STATE.WAITING_PIX && Date.now() - new Date(order.createdAt).getTime() > 60 * 60 * 1000) {
    return { ok: false, status: 410, error: "Este pedido Pix expirou. Gere um novo pedido para continuar." };
  }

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
  let useSepolia;
  try { useSepolia = sepoliaEnabled(); } catch {
    return { ok: false, status: 503, error: "A configuração de emissão está inválida. Consulte o suporte da demonstração." };
  }
  if (useSepolia) {
    const lockToken = await acquireIssuerLock(sql);
    if (!lockToken) return { ok: false, status: 503, error: "O registro de outra compra está em andamento. Aguarde e consulte este pedido novamente." };
    try {
      const [current] = await sql`SELECT quantity, state, chain_tx_hash AS "chainTxHash", chain_tx_submitted_at AS "chainTxSubmittedAt",
          chain_recovery_cursor AS "chainRecoveryCursor"
        FROM lina_demo_orders WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid`;
      if (current?.state === ORDER_STATE.REGISTERED) return { ok: true, chainTxHash: current.chainTxHash };
      if (!current || current.state !== ORDER_STATE.PIX_RECEIVED) return { ok: false, status: 409, error: "Etapa ainda indisponível." };
      chainTxHash = await issueOrderOnSepolia(orderId, current.quantity, {
        existingHash: current.chainTxHash,
        submittedAt: current.chainTxSubmittedAt,
        recoveryCursor: current.chainRecoveryCursor,
        onBroadcast: async hash => {
          await sql`UPDATE lina_demo_orders SET chain_tx_hash = ${hash},
              chain_tx_submitted_at = CASE WHEN ${hash} IS NULL THEN NULL ELSE now() END,
              chain_recovery_cursor = CASE WHEN ${hash} IS NULL THEN NULL ELSE chain_recovery_cursor END
            WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND state = ${ORDER_STATE.PIX_RECEIVED}`;
        },
        onRecoveryCursor: async cursor => {
          await sql`UPDATE lina_demo_orders SET chain_recovery_cursor = ${cursor.toString()}::bigint
            WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND state = ${ORDER_STATE.PIX_RECEIVED}`;
        },
      });
    } catch (error) {
      if (error?.code === "CHAIN_DEMO_SOLD_OUT") return { ok: false, status: 410, error: "A demonstração chegou ao limite de cotas disponíveis. Não tente pagar este pedido novamente." };
      return { ok: false, status: 503, error: "Não foi possível concluir o registro agora. Seu pedido foi mantido; consulte novamente sem pagar outra vez." };
    } finally {
      await releaseIssuerLock(sql, lockToken);
    }
  }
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
