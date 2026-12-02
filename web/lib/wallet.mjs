import { randomUUID } from "node:crypto";
import { database } from "./db.mjs";
import { ORDER_STATE, SHARE_REDEMPTION_VALUE_BRL, TRANSITIONS } from "./orders.mjs";
import { getSepoliaRemainingSupply, issueOrderOnSepolia, sepoliaEnabled } from "./sepolia.mjs";

export const EMPTY_WALLET = Object.freeze({ signedIn: false, balance: 0, orders: [], redemptions: [], transfers: [] });

const MAX_ORDERS_PER_PROFILE = 5;
const PROFILES = Object.freeze({
  luiza: { id: "luiza", displayName: "Luiza Moya", walletLabel: "Carteira da Luiza", pixDestination: "Luiza Moya ••42" },
  guardian: { id: "guardian", displayName: "Pessoa de confiança", walletLabel: "Carteira da pessoa de confiança", pixDestination: "Pessoa de confiança ••18" },
});
const invalidChainConfigurationError = () => {
  try {
    sepoliaEnabled();
    return null;
  } catch {
    return { ok: false, status: 503, error: "A configuração de emissão está inválida." };
  }
};

const simulationOnlyOperationError = () => {
  const invalidConfiguration = invalidChainConfigurationError();
  if (invalidConfiguration) return invalidConfiguration;
  return sepoliaEnabled() ? { ok: false, status: 503, error: "Esta operação ainda não está habilitada na Sepolia." } : null;
};

export async function openDemoSession(sessionId, initialIdentity = "luiza") {
  const sql = database();
  const identity = typeof initialIdentity === "string" && Object.hasOwn(PROFILES, initialIdentity) ? initialIdentity : "luiza";
  await sql`INSERT INTO lina_demo_sessions (session_id, identity_id) VALUES (${sessionId}::uuid, ${identity})
    ON CONFLICT (session_id) DO NOTHING`;
}

async function identityForSession(sessionId) {
  const sql = database();
  const [existing] = await sql`SELECT identity_id AS "identityId" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  if (existing) return existing.identityId;
  await openDemoSession(sessionId);
  return "luiza";
}

export async function switchDemoProfile(sessionId, identityId) {
  if (typeof identityId !== "string" || !Object.hasOwn(PROFILES, identityId)) return { ok: false, status: 400, error: "Perfil indisponível." };
  const sql = database();
  await openDemoSession(sessionId);
  await sql`UPDATE lina_demo_sessions SET identity_id = ${identityId} WHERE session_id = ${sessionId}::uuid`;
  return { ok: true };
}

async function demoIdentity(sessionId) {
  const identityId = await identityForSession(sessionId);
  return { identityId, profile: PROFILES[identityId] };
}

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
 * Balance = eligible registered purchases + completed incoming transfers - outgoing transfers
 * and active redemptions. In Sepolia, a purchase is eligible only with its on-chain transaction.
 * Pix received or waiting never adds shares to the balance.
 * `orders` lists purchases, newest first; orders from the retired "redeemed" state are left out.
 */
export async function getWallet(sessionId) {
  const sql = database();
  const identityId = await identityForSession(sessionId);
  let chainMode = "simulation";
  try { if (sepoliaEnabled()) chainMode = "sepolia"; } catch { chainMode = "invalid"; }
  const includeAllPurchases = chainMode !== "sepolia";
  const [orders, redemptions, transfers, [spend], [recovery]] = await sql.transaction([
    sql`SELECT id, quantity, state, chain_tx_hash AS "chainTxHash" FROM lina_demo_orders
      WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state <> 'redeemed'
        AND (${includeAllPurchases} OR state <> 'registered' OR chain_tx_hash IS NOT NULL)
      ORDER BY created_at DESC, id`,
    sql`SELECT id, quantity, state, value_brl AS "valueBrl", pix_destination AS "pixDestination", credited_at AS "creditedAt", created_at AS "createdAt"
      FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
      ORDER BY created_at DESC, id`,
    sql`SELECT id, from_identity AS "fromIdentity", to_identity AS "toIdentity", quantity, created_at AS "createdAt"
      FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND (from_identity = ${identityId} OR to_identity = ${identityId})
        AND state = 'completed'
      ORDER BY created_at DESC, id`,
    sql`SELECT
      (SELECT coalesce(sum(quantity), 0) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
        AND state = 'registered' AND (${includeAllPurchases} OR chain_tx_hash IS NOT NULL))
      + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND to_identity = ${identityId}
        AND state = 'completed')
      - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId}
        AND state = 'completed')
      - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
        AND state NOT IN ('cancelled', 'failed')) AS balance,
      (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'completed'
        AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
      + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')
        AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')) AS daily_spent`,
    sql`SELECT id, owner_identity AS "ownerIdentity", guardian_identity AS "guardianIdentity", device_label AS "deviceLabel",
        CASE WHEN expires_at <= now() AND state IN ('waiting_guardian', 'waiting_delay') THEN 'expired' ELSE state END AS state,
        created_at AS "createdAt", execute_at AS "executeAt", expires_at AS "expiresAt"
      FROM lina_demo_recovery_requests WHERE session_id = ${sessionId}::uuid AND (owner_identity = ${identityId} OR guardian_identity = ${identityId})
        AND ${chainMode === "simulation"}
      ORDER BY created_at DESC LIMIT 1`,
  ]);
  const profile = PROFILES[identityId];
  const wallet = { signedIn: true, profile, chainMode, serverNow: Date.now(), balance: Number(spend.balance), orders, redemptions, transfers, dailyLimit: { limit: 5, spent: Number(spend.daily_spent), remaining: Math.max(0, 5 - Number(spend.daily_spent)), resetsAt: "00:00 · horário de Brasília" }, recovery: recovery ?? null };
  return wallet;
}

export async function createOrder(sessionId, quantity) {
  const sql = database();
  const identityId = await identityForSession(sessionId);
  const id = randomUUID();
  let useSepolia;
  try { useSepolia = sepoliaEnabled(); } catch {
    return { ok: false, status: 503, error: "A configuração de emissão está inválida. Consulte o suporte da demonstração." };
  }
  if (useSepolia && identityId !== "luiza") return { ok: false, status: 503, error: "Compras da pessoa de confiança ainda não estão habilitadas na Sepolia." };
  const lockToken = useSepolia ? await acquireIssuerLock(sql) : null;
  if (useSepolia && !lockToken) return { ok: false, status: 503, error: "O registro de outra compra está em andamento. Aguarde e tente novamente." };
  try {
    if (useSepolia) {
      let remainingSupply;
      try { remainingSupply = await getSepoliaRemainingSupply(); } catch {
        return { ok: false, status: 503, error: "Não foi possível consultar a rede. Tente gerar o Pix novamente." };
      }
      const [reserved] = await sql`SELECT coalesce(sum(quantity), 0)::bigint AS quantity FROM lina_demo_orders
        WHERE (state = ${ORDER_STATE.PIX_RECEIVED}
          OR (state = ${ORDER_STATE.WAITING_PIX} AND created_at > now() - interval '1 hour'))`;
      if (remainingSupply < (BigInt(reserved.quantity) + BigInt(quantity)) * 10n ** 18n) {
        return { ok: false, status: 410, error: "A demonstração chegou ao limite de cotas disponíveis. Não gere um Pix para este investimento." };
      }
    }
    const [, inserted] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text))`,
      sql`INSERT INTO lina_demo_orders (id, session_id, identity_id, quantity, state)
        SELECT ${id}::uuid, ${sessionId}::uuid, ${identityId}, ${quantity}, ${ORDER_STATE.WAITING_PIX}
        WHERE (SELECT count(*) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
          AND state IN (${ORDER_STATE.WAITING_PIX}, ${ORDER_STATE.PIX_RECEIVED})) < ${MAX_ORDERS_PER_PROFILE}
        RETURNING id`,
    ]);
    if (!inserted.length) return { ok: false, status: 429, error: "Esta conta já atingiu o limite de 5 pedidos ativos de demonstração." };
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
  const identityId = await identityForSession(sessionId);
  const [from, to] = TRANSITIONS[action];
  const [updated] = await sql`UPDATE lina_demo_orders SET state = ${to}
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${from}
      AND (${action} <> 'pay' OR created_at > now() - interval '1 hour') RETURNING id`;
  if (updated) return { ok: true };

  const [order] = await sql`SELECT state, created_at AS "createdAt" FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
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
  const identityId = await identityForSession(sessionId);
  const [order] = await sql`SELECT id, quantity, state, chain_tx_hash AS "chainTxHash"
    FROM lina_demo_orders WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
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
        FROM lina_demo_orders WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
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
            WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${ORDER_STATE.PIX_RECEIVED}`;
        },
        onRecoveryCursor: async cursor => {
          await sql`UPDATE lina_demo_orders SET chain_recovery_cursor = ${cursor.toString()}::bigint
            WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${ORDER_STATE.PIX_RECEIVED}`;
        },
      });
    } catch (error) {
      if (error?.code === "CHAIN_DEMO_SOLD_OUT") return { ok: false, status: 410, error: "A demonstração chegou ao limite de cotas disponíveis. Não tente pagar este pedido novamente." };
      const safeCode = Number.isInteger(error?.code)
        ? error.code
        : typeof error?.code === "string" && /^[A-Z0-9_-]{1,80}$/.test(error.code) ? error.code : "UNCLASSIFIED";
      console.error("Lina Sepolia registration failed", { name: error?.name || "Error", code: safeCode });
      if (error?.code === "CHAIN_RECOVERY_PENDING") {
        return { ok: false, status: 503, error: "As cotas estão sendo confirmadas na rede. Aguarde alguns segundos e consulte este mesmo pedido novamente; não pague outra vez." };
      }
      return { ok: false, status: 503, error: "Não foi possível concluir o registro agora. Seu pedido foi mantido; consulte novamente sem pagar outra vez." };
    } finally {
      await releaseIssuerLock(sql, lockToken);
    }
  }
  const [updated] = await sql`UPDATE lina_demo_orders SET state = ${ORDER_STATE.REGISTERED}, chain_tx_hash = ${chainTxHash}
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${ORDER_STATE.PIX_RECEIVED}
    RETURNING chain_tx_hash AS "chainTxHash"`;
  if (updated) return { ok: true, chainTxHash: updated.chainTxHash };

  const [current] = await sql`SELECT state, chain_tx_hash AS "chainTxHash" FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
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
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const includeAllPurchases = !sepoliaEnabled();
  const { identityId, profile } = await demoIdentity(sessionId);
  const valueBrl = quantity * SHARE_REDEMPTION_VALUE_BRL * 100;
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
    sql`INSERT INTO lina_demo_redemptions (id, session_id, identity_id, quantity, state, value_brl, pix_destination)
      SELECT ${redemptionId}::uuid, ${sessionId}::uuid, ${identityId}, ${quantity}::int, 'locked', ${valueBrl}, ${profile.pixDestination}
      WHERE (SELECT coalesce(sum(quantity), 0) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
          AND state = 'registered' AND (${includeAllPurchases} OR chain_tx_hash IS NOT NULL))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND to_identity = ${identityId} AND state = 'completed')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'completed')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')) >= ${quantity}::int
        AND (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'completed'
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          + ${quantity}::int <= 5
      ON CONFLICT (id) DO NOTHING RETURNING id`,
  ]);
  if (inserted.length) return { ok: true, state: "locked" };

  const [existing] = await sql`SELECT quantity, state FROM lina_demo_redemptions
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (existing && existing.quantity === quantity) return { ok: true, state: existing.state };
  if (!existing) {
    const wallet = await getWallet(sessionId);
    if (wallet.dailyLimit.remaining < quantity) return { ok: false, status: 429, error: "Esse resgate ultrapassa o limite diário. O limite reinicia à meia-noite de Brasília." };
    return { ok: false, status: 409, error: "Você não tem cotas suficientes para esse resgate." };
  }
  return { ok: false, status: 409, error: "Esse resgate já foi feito com outra quantidade." };
}

export async function advanceRedemption(sessionId, redemptionId) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId);
  const [redemption] = await sql`SELECT id, quantity, state FROM lina_demo_redemptions
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!redemption) return { ok: false, status: 404, error: "Resgate indisponível." };
  if (redemption.state === "finalized" || redemption.state === "cancelled") return { ok: true, state: redemption.state };

  if (redemption.state === "locked") {
    await sql`UPDATE lina_demo_redemptions SET state = 'verified', updated_at = now()
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'locked'`;
  } else if (redemption.state === "verified") {
    await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
      sql`UPDATE lina_demo_redemptions SET state = 'pix_credited', credited_at = now(), updated_at = now()
        WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'verified'`,
      sql`INSERT INTO lina_demo_pix_ledger (redemption_id, entry_type, amount_brl)
        SELECT id, 'credit', value_brl FROM lina_demo_redemptions
        WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'pix_credited'
          AND NOT EXISTS (SELECT 1 FROM lina_demo_pix_ledger WHERE redemption_id = ${redemptionId}::uuid AND entry_type = 'credit')`,
    ]);
  } else if (redemption.state === "pix_credited") {
    await sql`UPDATE lina_demo_redemptions SET state = 'finalized', updated_at = now()
      WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'pix_credited'`;
  }
  const [current] = await sql`SELECT state FROM lina_demo_redemptions WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  return { ok: true, state: current.state };
}

export async function cancelRedemption(sessionId, redemptionId) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId);
  const [cancelled] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
    sql`UPDATE lina_demo_redemptions SET state = 'cancelled', updated_at = now()
      WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state IN ('locked', 'verified') RETURNING id`,
  ]);
  if (cancelled.length) return { ok: true };
  const [current] = await sql`SELECT state FROM lina_demo_redemptions WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!current) return { ok: false, status: 404, error: "Resgate indisponível." };
  return { ok: false, status: 409, error: "Depois que o Pix simulado é liberado, o resgate precisa ser finalizado." };
}

export async function transferShares(sessionId, transferId, quantity, toIdentity) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const includeAllPurchases = !sepoliaEnabled();
  const { identityId } = await demoIdentity(sessionId);
  if (!Object.hasOwn(PROFILES, toIdentity) || toIdentity === identityId) return { ok: false, status: 400, error: "Escolha a outra conta de demonstração." };
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
    sql`INSERT INTO lina_demo_transfers (id, session_id, from_identity, to_identity, quantity)
      SELECT ${transferId}::uuid, ${sessionId}::uuid, ${identityId}, ${toIdentity}, ${quantity}::int
      WHERE (SELECT coalesce(sum(quantity), 0) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
          AND state = 'registered' AND (${includeAllPurchases} OR chain_tx_hash IS NOT NULL))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND to_identity = ${identityId} AND state = 'completed')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'completed')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')) >= ${quantity}::int
        AND (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'completed'
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          + ${quantity}::int <= 5
      ON CONFLICT (id) DO NOTHING RETURNING id`,
  ]);
  if (inserted.length) return { ok: true };
  const [existing] = await sql`SELECT quantity, to_identity AS "toIdentity" FROM lina_demo_transfers
    WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId}`;
  if (existing?.quantity === quantity && existing.toIdentity === toIdentity) return { ok: true };
  const wallet = await getWallet(sessionId);
  if (wallet.dailyLimit.remaining < quantity) return { ok: false, status: 429, error: "Essa transferência ultrapassa o limite diário de 5 cotas. O limite reinicia à meia-noite de Brasília." };
  return { ok: false, status: 409, error: "Você não tem cotas suficientes para essa transferência." };
}

export async function startRecovery(sessionId, deviceLabel) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId);
  if (identityId !== "luiza") return { ok: false, status: 403, error: "Somente Luiza pode iniciar a recuperação desta carteira." };
  await sql`UPDATE lina_demo_recovery_requests SET state = 'expired'
    WHERE session_id = ${sessionId}::uuid AND owner_identity = 'luiza' AND state IN ('waiting_guardian', 'waiting_delay') AND expires_at <= now()`;
  const id = randomUUID();
  const [created] = await sql`INSERT INTO lina_demo_recovery_requests (id, session_id, device_label, state, expires_at)
    VALUES (${id}::uuid, ${sessionId}::uuid, ${String(deviceLabel || "Aparelho novo").slice(0, 80)}, 'waiting_guardian', now() + interval '24 hours')
    ON CONFLICT DO NOTHING RETURNING id`;
  if (created) return { ok: true, recoveryId: id };
  const [existing] = await sql`SELECT id FROM lina_demo_recovery_requests WHERE session_id = ${sessionId}::uuid AND owner_identity = 'luiza'
    AND state IN ('waiting_guardian', 'waiting_delay') ORDER BY created_at DESC LIMIT 1`;
  return existing ? { ok: true, recoveryId: existing.id } : { ok: false, status: 503, error: "Não foi possível iniciar a recuperação. Tente novamente." };
}

export async function approveRecovery(sessionId, recoveryId) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId);
  if (identityId !== "guardian") return { ok: false, status: 403, error: "A aprovação precisa ser feita pela pessoa de confiança." };
  const requestedDelay = Number(process.env.LINA_RECOVERY_DELAY_SECONDS ?? 180);
  const delaySeconds = Number.isInteger(requestedDelay) && requestedDelay >= 1 && requestedDelay <= 86_400 ? requestedDelay : 180;
  const [approved] = await sql`UPDATE lina_demo_recovery_requests SET state = 'waiting_delay', approved_at = now(),
      execute_at = now() + (${delaySeconds} * interval '1 second')
    WHERE id = ${recoveryId}::uuid AND session_id = ${sessionId}::uuid AND state = 'waiting_guardian' AND expires_at > now() RETURNING id`;
  if (approved) return { ok: true };
  return { ok: false, status: 409, error: "Este pedido de recuperação não está mais aguardando aprovação." };
}

export async function cancelRecovery(sessionId, recoveryId) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId);
  if (identityId !== "luiza") return { ok: false, status: 403, error: "Somente Luiza pode cancelar esta recuperação." };
  const [cancelled] = await sql`UPDATE lina_demo_recovery_requests SET state = 'cancelled', cancelled_at = now()
    WHERE id = ${recoveryId}::uuid AND session_id = ${sessionId}::uuid AND owner_identity = 'luiza' AND state = 'waiting_delay' RETURNING id`;
  if (cancelled) return { ok: true };
  return { ok: false, status: 409, error: "Esta recuperação não pode mais ser cancelada." };
}

export async function completeRecovery(sessionId, recoveryId) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId);
  if (identityId !== "luiza") return { ok: false, status: 403, error: "Somente Luiza pode concluir esta recuperação." };
  const [completed] = await sql`UPDATE lina_demo_recovery_requests SET state = 'completed', completed_at = now()
    WHERE id = ${recoveryId}::uuid AND session_id = ${sessionId}::uuid AND owner_identity = 'luiza' AND state = 'waiting_delay'
      AND execute_at <= now() AND expires_at > now() RETURNING id`;
  if (completed) return { ok: true };
  return { ok: false, status: 409, error: "O prazo de segurança ainda não terminou ou o pedido mudou." };
}
