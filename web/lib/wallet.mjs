import { randomUUID } from "node:crypto";
import { database } from "./db.mjs";
import { ORDER_STATE, SHARE_PRICE_BRL, SHARE_REDEMPTION_VALUE_BRL, TRANSITIONS } from "./orders.mjs";
import { passkeyMode } from "./passkey.mjs";
import { buildPixCode } from "./pix.mjs";
import { burnRedemptionOnSepolia, getSepoliaRemainingSupply, issueOrderOnSepolia, profileWallet, sepoliaEnabled, transferOnSepolia } from "./sepolia.mjs";
// Nível Difícil (contratos v2): conta inteligente por perfil, relayer patrocinado e custódia verificada.
import { accountAddressOf, chainFailure, mintOrderV2, redeemV2, transferV2 } from "./account.mjs";
import { chainV2Enabled, safeDetail } from "./chain-v2.mjs";
import { verifyAndRelease } from "./custody.mjs";

export const EMPTY_WALLET = Object.freeze({ signedIn: false, balance: 0, orders: [], redemptions: [], transfers: [] });

const MAX_ORDERS_PER_PROFILE = 5;
const PROFILES = Object.freeze({
  luiza: { id: "luiza", displayName: "Luiza Moya", walletLabel: "Carteira da Luiza", pixDestination: "Luiza Moya ••42" },
  guardian: { id: "guardian", displayName: "Pessoa de confiança", walletLabel: "Carteira da pessoa de confiança", pixDestination: "Pessoa de confiança ••18" },
});
const NAME_PATTERN = /^\p{L}[\p{L} '.-]{1,23}$/u;

/** A name typed at wallet creation: 2 to 24 characters, letters first. Returns null when it is not acceptable. */
export function cleanDisplayName(value) {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  return NAME_PATTERN.test(name) ? name : null;
}

/** The first profile slot carries the name the person typed, when there is one; otherwise it is Luiza. */
function namedProfile(identityId, name) {
  if (identityId !== "luiza" || !name) return PROFILES[identityId];
  return { ...PROFILES.luiza, displayName: name, walletLabel: `Carteira de ${name}`, pixDestination: `${name} ••42` };
}

export async function sessionDisplayName(sessionId) {
  const [row] = await database()`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`;
  return row?.name ?? null;
}

/** Names the wallet of a new person. Opens the session first so a first visit works. */
export async function setDisplayName(sessionId, name) {
  await openDemoSession(sessionId);
  await database()`UPDATE lina_demo_sessions SET display_name = ${name} WHERE session_id = ${sessionId}::uuid`;
}

const invalidChainConfigurationError = () => {
  try {
    sepoliaEnabled();
    return null;
  } catch {
    return { ok: false, status: 503, error: "Configuração da rede inválida. Consulte o suporte." };
  }
};

const simulationOnlyOperationError = () => {
  const invalidConfiguration = invalidChainConfigurationError();
  if (invalidConfiguration) return invalidConfiguration;
  return sepoliaEnabled() ? { ok: false, status: 503, error: "Esta operação ainda não está disponível no registro público." } : null;
};

/** A Pix code is only offered while the order waits for payment. */
function withPixCode(order) {
  return order.state === ORDER_STATE.WAITING_PIX ? { ...order, pixCode: buildPixCode(order.id, order.quantity * SHARE_PRICE_BRL) } : order;
}

export async function openDemoSession(sessionId, initialIdentity = "luiza") {
  const sql = database();
  const identity = typeof initialIdentity === "string" && Object.hasOwn(PROFILES, initialIdentity) ? initialIdentity : "luiza";
  await sql`INSERT INTO lina_demo_sessions (session_id, identity_id) VALUES (${sessionId}::uuid, ${identity})
    ON CONFLICT (session_id) DO NOTHING`;
}

async function identityForSession(sessionId, requestedIdentity) {
  if (typeof requestedIdentity === "string" && Object.hasOwn(PROFILES, requestedIdentity)) return requestedIdentity;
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

/** The profile an API call acts for: the requested one, or the one stored for the session. */
export const resolveIdentity = identityForSession;

async function demoIdentity(sessionId, requestedIdentity) {
  const identityId = await identityForSession(sessionId, requestedIdentity);
  return { identityId, profile: namedProfile(identityId, identityId === "luiza" ? await sessionDisplayName(sessionId) : null) };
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
export async function getWallet(sessionId, requestedIdentity, { ensureSession = false } = {}) {
  const sql = database();
  const identityId = await identityForSession(sessionId, requestedIdentity);
  let chainMode = "simulation";
  try { if (sepoliaEnabled()) chainMode = "sepolia"; } catch { chainMode = "invalid"; }
  const includeAllPurchases = chainMode !== "sepolia";
  const queries = [];
  if (ensureSession) {
    queries.push(sql`INSERT INTO lina_demo_sessions (session_id, identity_id) VALUES (${sessionId}::uuid, ${identityId})
      ON CONFLICT (session_id) DO NOTHING`);
  }
  queries.push(
    sql`SELECT id, quantity, state, chain_tx_hash AS "chainTxHash" FROM lina_demo_orders
      WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state <> 'redeemed'
        AND (${includeAllPurchases} OR state <> 'registered' OR chain_tx_hash IS NOT NULL)
      ORDER BY created_at DESC, id`,
    sql`SELECT id, quantity, state, value_brl AS "valueBrl", pix_destination AS "pixDestination", credited_at AS "creditedAt", burn_tx_hash AS "burnTxHash", created_at AS "createdAt"
      FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
      ORDER BY created_at DESC, id`,
    sql`SELECT id, from_identity AS "fromIdentity", to_identity AS "toIdentity", quantity, chain_tx_hash AS "chainTxHash", created_at AS "createdAt"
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
      (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state IN ('completed', 'pending')
        AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
      + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')
        AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')) AS daily_spent`,
    sql`SELECT id, owner_identity AS "ownerIdentity", guardian_identity AS "guardianIdentity", device_label AS "deviceLabel",
        CASE WHEN expires_at <= now() AND state IN ('waiting_guardian', 'waiting_delay') THEN 'expired' ELSE state END AS state,
        created_at AS "createdAt", execute_at AS "executeAt", expires_at AS "expiresAt"
      FROM lina_demo_recovery_requests WHERE session_id = ${sessionId}::uuid AND (owner_identity = ${identityId} OR guardian_identity = ${identityId})
        AND ${chainMode === "simulation"}
      ORDER BY created_at DESC LIMIT 1`,
    sql`SELECT display_name AS "name" FROM lina_demo_sessions WHERE session_id = ${sessionId}::uuid`,
  );
  const results = await sql.transaction(queries);
  const [orders, redemptions, transfers, [spend], [recovery], [sessionRow]] = results.slice(ensureSession ? 1 : 0);
  const profile = namedProfile(identityId, sessionRow?.name);
  // A session without a typed name is a ready-made demo profile: the server may confirm its operations (lib/demo-signer.mjs).
  const wallet = { signedIn: true, profile, demoProfile: !sessionRow?.name, chainMode, chainAddress: chainMode === "sepolia" ? (chainV2Enabled() ? await accountAddressOf(sessionId, identityId) : profileWallet(sessionId, identityId)) : null, chainVersion: chainMode === "sepolia" ? (chainV2Enabled() ? "v2" : "v1") : null, passkeyMode: passkeyMode(), serverNow: Date.now(), balance: Number(spend.balance), orders: orders.map(withPixCode), redemptions, transfers, dailyLimit: { limit: 5, spent: Number(spend.daily_spent), remaining: Math.max(0, 5 - Number(spend.daily_spent)), resetsAt: "00:00 · horário de Brasília" }, recovery: recovery ?? null };
  return wallet;
}

export async function createOrder(sessionId, quantity, requestedIdentity) {
  const sql = database();
  const identityId = await identityForSession(sessionId, requestedIdentity);
  const id = randomUUID();
  let useSepolia;
  try { useSepolia = sepoliaEnabled(); } catch {
    return { ok: false, status: 503, error: "Configuração da rede inválida. Consulte o suporte." };
  }
  if (useSepolia && identityId !== "luiza") return { ok: false, status: 503, error: "Nesta demonstração, as compras estão disponíveis só para Luiza." };
  const v1Supply = useSepolia && !chainV2Enabled(); // v2 has no global cap: no supply check, no issuer lock here
  const lockToken = v1Supply ? await acquireIssuerLock(sql) : null;
  if (v1Supply && !lockToken) return { ok: false, status: 503, error: "Outra compra está sendo registrada. Tente novamente." };
  try {
    if (v1Supply) {
      let remainingSupply;
      try { remainingSupply = await getSepoliaRemainingSupply(); } catch (error) {
        const detail = String(error?.shortMessage ?? error?.message ?? "").replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
        console.error("Lina Sepolia supply check failed", { name: error?.name || "Error", detail });
        return { ok: false, status: 503, error: "Não foi possível consultar o registro público. Tente novamente." };
      }
      const [reserved] = await sql`SELECT coalesce(sum(quantity), 0)::bigint AS quantity FROM lina_demo_orders
        WHERE (state = ${ORDER_STATE.PIX_RECEIVED}
          OR (state = ${ORDER_STATE.WAITING_PIX} AND created_at > now() - interval '1 hour'))`;
      if (remainingSupply < (BigInt(reserved.quantity) + BigInt(quantity)) * 10n ** 18n) {
        return { ok: false, status: 410, error: "Limite de cotas da demo atingido. Não gere o Pix." };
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
    if (!inserted.length) return { ok: false, status: 429, error: "Esta conta já tem 5 pedidos ativos. Conclua um ou aguarde a expiração." };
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
export async function advanceOrder(sessionId, orderId, action, requestedIdentity) {
  const sql = database();
  const identityId = await identityForSession(sessionId, requestedIdentity);
  const [from, to] = TRANSITIONS[action];
  const [updated] = await sql`UPDATE lina_demo_orders SET state = ${to}
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${from}
      AND (${action} <> 'pay' OR created_at > now() - interval '1 hour') RETURNING id`;
  if (updated) return { ok: true };

  const [order] = await sql`SELECT state, created_at AS "createdAt" FROM lina_demo_orders
    WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!order) return { ok: false, status: 404, error: "Pedido indisponível." };
  if (action === "pay" && order.state === ORDER_STATE.WAITING_PIX && Date.now() - new Date(order.createdAt).getTime() > 60 * 60 * 1000) {
    return { ok: false, status: 410, error: "Pedido Pix expirado. Gere outro para continuar." };
  }

  // A repeated request is idempotent: the order is already where this action leads.
  // Paying an order that has moved further along is also harmless.
  const alreadyApplied = order.state === to;
  const paidEarlier = action === "pay" && order.state === ORDER_STATE.REGISTERED;
  if (alreadyApplied || paidEarlier) return { ok: true };
  return { ok: false, status: 409, error: "Etapa ainda indisponível." };
}

/** Confirms the Pix order only after its share issuance is complete. */
export async function registerOrder(sessionId, orderId, requestedIdentity) {
  const sql = database();
  const identityId = await identityForSession(sessionId, requestedIdentity);
  const [order] = await sql`SELECT id, quantity, state, chain_tx_hash AS "chainTxHash"
    FROM lina_demo_orders WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!order) return { ok: false, status: 404, error: "Pedido indisponível." };
  if (order.state === ORDER_STATE.REGISTERED) return { ok: true, chainTxHash: order.chainTxHash };
  if (order.state !== ORDER_STATE.PIX_RECEIVED) return { ok: false, status: 409, error: "Etapa ainda indisponível." };

  let chainTxHash = null;
  let useSepolia;
  try { useSepolia = sepoliaEnabled(); } catch {
    return { ok: false, status: 503, error: "Configuração da rede inválida. Consulte o suporte." };
  }
  if (useSepolia && chainV2Enabled()) {
    // v2: the relayer serializes issuer sends itself; the mint goes to the profile's LinaAccount (created on first use).
    try {
      chainTxHash = await mintOrderV2({ sessionId, identityId, orderId, quantity: order.quantity });
    } catch (error) {
      console.error("Lina v2 registration failed", { code: error?.code ?? "UNCLASSIFIED", detail: safeDetail(error) });
      const status = error?.status === 429 ? 429 : 503;
      return { ok: false, status, error: status === 429 ? error.message : "Registro pendente. Consulte este pedido novamente; não pague de novo." };
    }
  } else if (useSepolia) {
    const lockToken = await acquireIssuerLock(sql);
    if (!lockToken) return { ok: false, status: 503, error: "Outra compra está sendo registrada. Consulte este pedido novamente." };
    try {
      const [current] = await sql`SELECT quantity, state, chain_tx_hash AS "chainTxHash", chain_tx_submitted_at AS "chainTxSubmittedAt",
          chain_recovery_cursor AS "chainRecoveryCursor"
        FROM lina_demo_orders WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
      if (current?.state === ORDER_STATE.REGISTERED) return { ok: true, chainTxHash: current.chainTxHash };
      if (!current || current.state !== ORDER_STATE.PIX_RECEIVED) return { ok: false, status: 409, error: "Etapa ainda indisponível." };
      chainTxHash = await issueOrderOnSepolia(orderId, current.quantity, {
        recipient: profileWallet(sessionId, identityId),
        existingHash: current.chainTxHash,
        submittedAt: current.chainTxSubmittedAt,
        recoveryCursor: current.chainRecoveryCursor,
        onBroadcast: async hash => {
          await sql`UPDATE lina_demo_orders SET chain_tx_hash = ${hash}::text,
              chain_tx_submitted_at = CASE WHEN ${hash}::text IS NULL THEN NULL ELSE now() END,
              chain_recovery_cursor = CASE WHEN ${hash}::text IS NULL THEN NULL ELSE chain_recovery_cursor END
            WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${ORDER_STATE.PIX_RECEIVED}`;
        },
        onRecoveryCursor: async cursor => {
          await sql`UPDATE lina_demo_orders SET chain_recovery_cursor = ${cursor.toString()}::bigint
            WHERE id = ${orderId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = ${ORDER_STATE.PIX_RECEIVED}`;
        },
      });
    } catch (error) {
      if (error?.code === "CHAIN_DEMO_SOLD_OUT") return { ok: false, status: 410, error: "Limite de cotas da demo atingido. Não pague este pedido." };
      const safeCode = Number.isInteger(error?.code)
        ? error.code
        : typeof error?.code === "string" && /^[A-Z0-9_-]{1,80}$/.test(error.code) ? error.code : "UNCLASSIFIED";
      // Short message only: viem's shortMessage omits request bodies, so no RPC URL or key is logged.
      const detail = String(error?.shortMessage ?? error?.message ?? "").replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
      console.error("Lina Sepolia registration failed", { name: error?.name || "Error", code: safeCode, detail });
      if (error?.code === "CHAIN_RECOVERY_PENDING") {
        return { ok: false, status: 503, error: "Confirmação em andamento. Aguarde e consulte este pedido; não pague de novo." };
      }
      return { ok: false, status: 503, error: "Registro pendente. Consulte este pedido novamente; não pague de novo." };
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
  return { ok: false, status: 409, error: "O pedido mudou. Consulte o registro novamente." };
}

/**
 * Redeems `quantity` shares from the balance. `redemptionId` comes from the client and makes the
 * request idempotent: repeating it with the same quantity changes nothing. A per-session advisory
 * lock keeps two concurrent requests from spending the same shares twice.
 * Resolves to `{ ok: true }` or `{ ok: false, status, error }`.
 */
export async function redeemShares(sessionId, redemptionId, quantity, requestedIdentity) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const includeAllPurchases = !sepoliaEnabled();
  const { identityId, profile } = await demoIdentity(sessionId, requestedIdentity);
  const valueBrl = quantity * SHARE_REDEMPTION_VALUE_BRL * 100;
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
    sql`INSERT INTO lina_demo_redemptions (id, session_id, identity_id, quantity, state, value_brl, pix_destination)
      SELECT ${redemptionId}::uuid, ${sessionId}::uuid, ${identityId}, ${quantity}::int, 'locked', ${valueBrl}, ${profile.pixDestination}
      WHERE (SELECT coalesce(sum(quantity), 0) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
          AND state = 'registered' AND (${includeAllPurchases} OR chain_tx_hash IS NOT NULL))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND to_identity = ${identityId} AND state = 'completed')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state IN ('completed', 'pending'))
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')) >= ${quantity}::int
        AND (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state IN ('completed', 'pending')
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
    const wallet = await getWallet(sessionId, identityId);
    if (wallet.dailyLimit.remaining < quantity) return { ok: false, status: 429, error: "Limite diário excedido. Renova à meia-noite de Brasília." };
    return { ok: false, status: 409, error: "Você não tem cotas suficientes para esse resgate." };
  }
  return { ok: false, status: 409, error: "Esse resgate já foi feito com outra quantidade." };
}

/**
 * Burns the redemption's shares on Sepolia before any Pix is credited. The state moves to
 * 'burning' first, which blocks cancellation; a retry resumes the same burn by its saved hash.
 * A wallet without enough on-chain shares fails the redemption and returns the shares.
 */
async function burnRedemption(sql, sessionId, redemptionId, identityId, quantity) {
  if (chainV2Enabled()) return burnRedemptionV2(sql, sessionId, redemptionId, identityId, quantity);
  const lockToken = await acquireIssuerLock(sql);
  if (!lockToken) return { ok: false, status: 503, error: "Outra operação na rede está em andamento. Tente novamente." };
  try {
    await sql`UPDATE lina_demo_redemptions SET state = 'burning', updated_at = now()
      WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'verified'`;
    const [current] = await sql`SELECT state, burn_tx_hash AS "hash", burn_submitted_at AS "submittedAt", burn_recovery_cursor AS "cursor"
      FROM lina_demo_redemptions WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
    if (current?.state !== "burning") return { ok: false, status: 409, error: "O resgate mudou. Consulte novamente." };
    await burnRedemptionOnSepolia(redemptionId, quantity, profileWallet(sessionId, identityId), {
      existingHash: current.hash,
      submittedAt: current.submittedAt,
      recoveryCursor: current.cursor,
      onBroadcast: async hash => {
        await sql`UPDATE lina_demo_redemptions SET burn_tx_hash = ${hash}::text,
            burn_submitted_at = CASE WHEN ${hash}::text IS NULL THEN NULL ELSE now() END, updated_at = now()
          WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'burning'`;
      },
      onRecoveryCursor: async cursor => {
        await sql`UPDATE lina_demo_redemptions SET burn_recovery_cursor = ${cursor.toString()}::bigint
          WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'burning'`;
      },
    }).then(async hash => {
      await sql`UPDATE lina_demo_redemptions SET burn_tx_hash = ${hash}::text WHERE id = ${redemptionId}::uuid
        AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
    });
    return { ok: true };
  } catch (error) {
    if (error?.code === "CHAIN_INSUFFICIENT_SHARES" || error?.code === "CHAIN_DAILY_LIMIT") {
      await sql`UPDATE lina_demo_redemptions SET state = 'failed', updated_at = now()
        WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'burning' AND burn_tx_hash IS NULL`;
      return { ok: false, status: 409, error: "O registro público não tem cotas ou limite para esta baixa. Suas cotas voltaram para a carteira." };
    }
    const detail = String(error?.shortMessage ?? error?.message ?? "").replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
    console.error("Lina Sepolia burn failed", { name: error?.name || "Error", code: typeof error?.code === "string" ? error.code.slice(0, 80) : "UNCLASSIFIED", detail });
    return { ok: false, status: 503, error: "Baixa das cotas em andamento ou pendente. Consulte este resgate novamente; ele continua o mesmo pedido." };
  } finally {
    await releaseIssuerLock(sql, lockToken);
  }
}

export async function advanceRedemption(sessionId, redemptionId, requestedIdentity) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  const [redemption] = await sql`SELECT id, quantity, state FROM lina_demo_redemptions
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!redemption) return { ok: false, status: 404, error: "Resgate indisponível." };
  if (redemption.state === "finalized" || redemption.state === "cancelled") return { ok: true, state: redemption.state };

  if (redemption.state === "locked") {
    await sql`UPDATE lina_demo_redemptions SET state = 'verified', updated_at = now()
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'locked'`;
  } else if (redemption.state === "verified" || redemption.state === "burning") {
    if (sepoliaEnabled()) {
      const burned = await burnRedemption(sql, sessionId, redemptionId, identityId, redemption.quantity);
      if (!burned.ok) return burned;
    }
    await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
      sql`UPDATE lina_demo_redemptions SET state = 'pix_credited', credited_at = now(), updated_at = now()
        WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state IN ('verified', 'burning')`,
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

export async function cancelRedemption(sessionId, redemptionId, requestedIdentity) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  const [cancelled] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
    sql`UPDATE lina_demo_redemptions SET state = 'cancelled', updated_at = now()
      WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state IN ('locked', 'verified') RETURNING id`,
  ]);
  if (cancelled.length) return { ok: true };
  const [current] = await sql`SELECT state FROM lina_demo_redemptions WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (!current) return { ok: false, status: 404, error: "Resgate indisponível." };
  return { ok: false, status: 409, error: "Resgate em andamento ou Pix liberado. Continue o resgate para concluir." };
}

/** Moves a pending transfer on-chain, then completes it. A retry with the same id resumes the same transfer. */
async function settleTransfer(sql, sessionId, transferId, identityId, toIdentity, quantity) {
  if (chainV2Enabled()) return settleTransferV2(sql, sessionId, transferId, identityId, toIdentity, quantity);
  const lockToken = await acquireIssuerLock(sql);
  if (!lockToken) return { ok: false, status: 503, error: "Outra operação na rede está em andamento. Tente novamente." };
  try {
    const [row] = await sql`SELECT state, chain_tx_hash AS "hash", chain_tx_submitted_at AS "submittedAt", chain_recovery_cursor AS "cursor"
      FROM lina_demo_transfers WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId}`;
    if (row?.state === "completed") return { ok: true };
    if (row?.state !== "pending") return { ok: false, status: 409, error: "Esta transferência não foi concluída. Volte à carteira e revise de novo." };
    const hash = await transferOnSepolia(transferId, quantity, profileWallet(sessionId, identityId), profileWallet(sessionId, toIdentity), {
      existingHash: row.hash,
      submittedAt: row.submittedAt,
      recoveryCursor: row.cursor,
      onBroadcast: async value => {
        await sql`UPDATE lina_demo_transfers SET chain_tx_hash = ${value}::text,
            chain_tx_submitted_at = CASE WHEN ${value}::text IS NULL THEN NULL ELSE now() END
          WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'pending'`;
      },
      onRecoveryCursor: async cursor => {
        await sql`UPDATE lina_demo_transfers SET chain_recovery_cursor = ${cursor.toString()}::bigint
          WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'pending'`;
      },
    });
    await sql`UPDATE lina_demo_transfers SET state = 'completed', chain_tx_hash = ${hash}::text
      WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'pending'`;
    return { ok: true };
  } catch (error) {
    if (error?.code === "CHAIN_INSUFFICIENT_SHARES" || error?.code === "CHAIN_DAILY_LIMIT") {
      await sql`UPDATE lina_demo_transfers SET state = 'cancelled'
        WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'pending' AND chain_tx_hash IS NULL`;
      return { ok: false, status: 409, error: "O registro público não tem cotas ou limite para esta transferência. Suas cotas continuam na carteira." };
    }
    const detail = String(error?.shortMessage ?? error?.message ?? "").replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
    console.error("Lina Sepolia transfer failed", { name: error?.name || "Error", code: typeof error?.code === "string" ? error.code.slice(0, 80) : "UNCLASSIFIED", detail });
    return { ok: false, status: 503, error: "Transferência pendente. Toque de novo para continuar a mesma transferência." };
  } finally {
    await releaseIssuerLock(sql, lockToken);
  }
}

export async function transferShares(sessionId, transferId, quantity, toIdentity, requestedIdentity) {
  const sql = database();
  const modeError = invalidChainConfigurationError();
  if (modeError) return modeError;
  const useChain = sepoliaEnabled();
  const includeAllPurchases = !useChain;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  if (!Object.hasOwn(PROFILES, toIdentity) || toIdentity === identityId) return { ok: false, status: 400, error: "Escolha a outra conta de demonstração." };
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}::text || ':' || ${identityId}))`,
    sql`INSERT INTO lina_demo_transfers (id, session_id, from_identity, to_identity, quantity, state)
      SELECT ${transferId}::uuid, ${sessionId}::uuid, ${identityId}, ${toIdentity}, ${quantity}::int, ${useChain ? "pending" : "completed"}
      WHERE (SELECT coalesce(sum(quantity), 0) FROM lina_demo_orders WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId}
          AND state = 'registered' AND (${includeAllPurchases} OR chain_tx_hash IS NOT NULL))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND to_identity = ${identityId} AND state = 'completed')
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state IN ('completed', 'pending'))
          - (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')) >= ${quantity}::int
        AND (SELECT coalesce(sum(quantity), 0) FROM lina_demo_transfers WHERE session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state IN ('completed', 'pending')
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          + (SELECT coalesce(sum(quantity), 0) FROM lina_demo_redemptions WHERE session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state NOT IN ('cancelled', 'failed')
              AND created_at >= (date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'))
          + ${quantity}::int <= 5
      ON CONFLICT (id) DO NOTHING RETURNING id`,
  ]);
  if (inserted.length) return useChain ? settleTransfer(sql, sessionId, transferId, identityId, toIdentity, quantity) : { ok: true };
  const [existing] = await sql`SELECT quantity, to_identity AS "toIdentity" FROM lina_demo_transfers
    WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId}`;
  if (existing?.quantity === quantity && existing.toIdentity === toIdentity) {
    return useChain ? settleTransfer(sql, sessionId, transferId, identityId, toIdentity, quantity) : { ok: true };
  }
  const wallet = await getWallet(sessionId, identityId);
  if (wallet.dailyLimit.remaining < quantity) return { ok: false, status: 429, error: "Limite diário de 5 cotas excedido. Renova à meia-noite de Brasília." };
  return { ok: false, status: 409, error: "Você não tem cotas suficientes para essa transferência." };
}

export async function startRecovery(sessionId, deviceLabel, requestedIdentity) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  if (identityId !== "luiza") return { ok: false, status: 403, error: "Só Luiza pode iniciar esta recuperação." };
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

export async function approveRecovery(sessionId, recoveryId, requestedIdentity) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  if (identityId !== "guardian") return { ok: false, status: 403, error: "Aprovação disponível para a pessoa de confiança." };
  const requestedDelay = Number(process.env.LINA_RECOVERY_DELAY_SECONDS ?? 180);
  const delaySeconds = Number.isInteger(requestedDelay) && requestedDelay >= 1 && requestedDelay <= 86_400 ? requestedDelay : 180;
  const [approved] = await sql`UPDATE lina_demo_recovery_requests SET state = 'waiting_delay', approved_at = now(),
      execute_at = now() + (${delaySeconds} * interval '1 second')
    WHERE id = ${recoveryId}::uuid AND session_id = ${sessionId}::uuid AND state = 'waiting_guardian' AND expires_at > now() RETURNING id`;
  if (approved) return { ok: true };
  return { ok: false, status: 409, error: "Este pedido de recuperação não está mais aguardando aprovação." };
}

export async function cancelRecovery(sessionId, recoveryId, requestedIdentity) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  if (identityId !== "luiza") return { ok: false, status: 403, error: "Só Luiza pode cancelar esta recuperação." };
  const [cancelled] = await sql`UPDATE lina_demo_recovery_requests SET state = 'cancelled', cancelled_at = now()
    WHERE id = ${recoveryId}::uuid AND session_id = ${sessionId}::uuid AND owner_identity = 'luiza' AND state = 'waiting_delay' RETURNING id`;
  if (cancelled) return { ok: true };
  return { ok: false, status: 409, error: "Esta recuperação não pode mais ser cancelada." };
}

export async function completeRecovery(sessionId, recoveryId, requestedIdentity) {
  const sql = database();
  const modeError = simulationOnlyOperationError();
  if (modeError) return modeError;
  const { identityId } = await demoIdentity(sessionId, requestedIdentity);
  if (identityId !== "luiza") return { ok: false, status: 403, error: "Só Luiza pode concluir esta recuperação." };
  const [completed] = await sql`UPDATE lina_demo_recovery_requests SET state = 'completed', completed_at = now()
    WHERE id = ${recoveryId}::uuid AND session_id = ${sessionId}::uuid AND owner_identity = 'luiza' AND state = 'waiting_delay'
      AND execute_at <= now() AND expires_at > now() RETURNING id`;
  if (completed) return { ok: true };
  return { ok: false, status: 409, error: "Aguarde o prazo de segurança ou confira o estado do pedido." };
}

// ---- Nível Difícil (v2) ---------------------------------------------------------------------------------
// The sender's LinaAccount executes the operation signed by its passkey (see lib/account.mjs); the issuer only relays
// and pays the network fee. A redemption's Pix is credited only after lib/custody.mjs verified the Redeemed event.

async function burnRedemptionV2(sql, sessionId, redemptionId, identityId, quantity) {
  await sql`UPDATE lina_demo_redemptions SET state = 'burning', updated_at = now()
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'verified'`;
  const [current] = await sql`SELECT state, burn_tx_hash AS "hash" FROM lina_demo_redemptions
    WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  if (current?.state !== "burning") return { ok: false, status: 409, error: "O resgate mudou. Consulte novamente." };
  let hash = current.hash;
  if (!hash) {
    try {
      hash = await redeemV2({ sessionId, identityId, redemptionId, quantity });
    } catch (error) {
      const failure = chainFailure(error);
      if (failure.final) {
        await sql`UPDATE lina_demo_redemptions SET state = 'failed', updated_at = now()
          WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId} AND state = 'burning' AND burn_tx_hash IS NULL`;
        return { ...failure, error: `${failure.error} Suas cotas continuam na carteira.` };
      }
      console.error("Lina v2 redemption failed", { code: failure.code, detail: safeDetail(error) });
      return { ok: false, status: 503, error: "Baixa das cotas em andamento ou pendente. Consulte este resgate novamente; ele continua o mesmo pedido.", code: failure.code };
    }
    await sql`UPDATE lina_demo_redemptions SET burn_tx_hash = ${hash}::text, burn_submitted_at = now(), updated_at = now()
      WHERE id = ${redemptionId}::uuid AND session_id = ${sessionId}::uuid AND identity_id = ${identityId}`;
  }
  // Custody bridge: read the Redeemed event independently; no Pix before it matches this redemption.
  try {
    const custody = await verifyAndRelease({ sessionId, identityId, redemptionId, quantity, txHash: hash });
    if (!custody.ok) return { ok: false, status: custody.status, error: custody.error, code: custody.pending ? "CUSTODY_PENDING" : "CUSTODY_REJECTED" };
  } catch (error) {
    console.error("Lina custody verification failed", { detail: safeDetail(error) });
    return { ok: false, status: 503, error: "Conferindo o registro público. O Pix é liberado em instantes; consulte novamente.", code: "CUSTODY_PENDING" };
  }
  return { ok: true };
}

async function settleTransferV2(sql, sessionId, transferId, identityId, toIdentity, quantity) {
  const [row] = await sql`SELECT state FROM lina_demo_transfers WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId}`;
  if (row?.state === "completed") return { ok: true };
  if (row?.state !== "pending") return { ok: false, status: 409, error: "Esta transferência não foi concluída. Volte à carteira e revise de novo." };
  try {
    const hash = await transferV2({ sessionId, identityId, transferId, quantity, toIdentity });
    await sql`UPDATE lina_demo_transfers SET state = 'completed', chain_tx_hash = ${hash}::text, chain_tx_submitted_at = coalesce(chain_tx_submitted_at, now())
      WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'pending'`;
    return { ok: true };
  } catch (error) {
    const failure = chainFailure(error);
    if (failure.final) {
      await sql`UPDATE lina_demo_transfers SET state = 'cancelled'
        WHERE id = ${transferId}::uuid AND session_id = ${sessionId}::uuid AND from_identity = ${identityId} AND state = 'pending'`;
      return { ...failure, error: `${failure.error} Suas cotas continuam na carteira.` };
    }
    console.error("Lina v2 transfer failed", { code: failure.code, detail: safeDetail(error) });
    return { ok: false, status: 503, error: "Transferência pendente. Toque de novo para continuar a mesma transferência.", code: failure.code };
  }
}
