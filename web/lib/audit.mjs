// Append-only, hash-chained audit trail (table audit_events). Each row stores
//   hash = sha256(prev_hash + "\n" + payload)
// where payload is the canonical JSON of the event, so changing or removing any earlier row breaks
// every later hash. The insert reads the previous hash under a transaction-scoped advisory lock, so
// concurrent writers keep one linear chain. `dedupeKey` makes a repeated step (a retried request) a no-op.
import { createHash } from "node:crypto";
import { database } from "./db.mjs";

const AUDIT_LOCK = 0x4c494e41; // "LINA"
const sha256 = text => createHash("sha256").update(text, "utf8").digest("hex");

/** Plain-language labels for the UI timeline. */
export const AUDIT_LABELS = Object.freeze({
  pix_webhook: "Banco Aurora confirmou o Pix (webhook assinado)",
  pix_received: "Pix recebido",
  account_created: "Conta Lina criada no registro público",
  shares_issued: "Cotas registradas na sua conta",
  transfer_executed: "Transferência confirmada pelo aparelho e registrada",
  redemption_executed: "Baixa das cotas confirmada pelo aparelho e registrada",
  redemption_verified: "Registro público conferido pela Lina",
  redemption_rejected: "Conferência do registro público recusada",
  payout_released: "Pagamento Pix liberado",
  nav_published: "Valor da cota publicado",
  recovery_requested: "Pedido de recuperação pelo aparelho novo",
  recovery_device_registered: "Aparelho novo cadastrado",
  recovery_approved: "Pessoa de confiança aprovou; prazo de segurança iniciado",
  recovery_cancelled: "Recuperação cancelada pelo aparelho antigo",
  recovery_completed: "Recuperação concluída: aparelho novo ativo",
  gas_sponsored: "Taxa de rede paga pela Lina",
});

const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(typeof value === "bigint" ? value.toString() : value ?? null);
};

/**
 * Appends one event. Never throws for a duplicate `dedupeKey`. Returns the stored row (or null for a duplicate).
 * subjectType: order | transfer | redemption | recovery | account | nav
 */
export async function appendAudit({ sessionId = null, identityId = null, subjectType, subjectId, eventType, data = {}, dedupeKey = null }) {
  const sql = database();
  const at = new Date().toISOString();
  const payload = canonical({ at, data, eventType, identityId, sessionId, subjectId: String(subjectId ?? ""), subjectType });
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(${AUDIT_LOCK})`,
    sql`INSERT INTO audit_events (session_id, identity_id, subject_type, subject_id, event_type, payload, prev_hash, hash, dedupe_key, created_at)
      SELECT ${sessionId}::uuid, ${identityId}, ${subjectType}, ${String(subjectId ?? "")}, ${eventType}, ${payload},
        prev.hash, encode(sha256(convert_to(coalesce(prev.hash, '') || E'\n' || ${payload}, 'UTF8')), 'hex'), ${dedupeKey}, ${at}::timestamptz
      FROM (SELECT 1) AS one LEFT JOIN LATERAL (SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1) AS prev ON true
      WHERE ${dedupeKey}::text IS NULL OR NOT EXISTS (SELECT 1 FROM audit_events WHERE dedupe_key = ${dedupeKey}::text)
      RETURNING id, hash`,
  ]);
  return rows[0] ?? null;
}

/** Same as appendAudit but never fails the business operation (the trail is evidence, not a gate). */
export async function auditSafe(event) {
  try {
    return await appendAudit(event);
  } catch (error) {
    console.error("Lina audit append failed", { eventType: event?.eventType, detail: String(error?.message ?? "").slice(0, 160) });
    return null;
  }
}

const toEvent = row => {
  const payload = JSON.parse(row.payload);
  return {
    id: Number(row.id), at: payload.at, type: row.eventType, label: AUDIT_LABELS[row.eventType] ?? row.eventType,
    subjectType: row.subjectType, subjectId: row.subjectId, identityId: row.identityId, data: payload.data, hash: row.hash, prevHash: row.prevHash,
  };
};

/** Recomputes the whole chain (bounded to the last `limit` rows); returns { valid, checked, brokenAt }. */
export async function verifyAuditChain({ limit = 5000 } = {}) {
  const rows = await database()`SELECT id, payload, prev_hash AS "prevHash", hash FROM (
      SELECT * FROM audit_events ORDER BY id DESC LIMIT ${limit}) AS tail ORDER BY id`;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (index > 0 && row.prevHash !== rows[index - 1].hash) return { valid: false, checked: index, brokenAt: Number(row.id) };
    if (sha256(`${row.prevHash ?? ""}\n${row.payload}`) !== row.hash) return { valid: false, checked: index, brokenAt: Number(row.id) };
  }
  return { valid: true, checked: rows.length, brokenAt: null };
}

/** Events of one session (optionally one subject: order, transfer, redemption or recovery id), oldest first. */
export async function auditTrail({ sessionId, subjectId = null, limit = 200 }) {
  const rows = await database()`SELECT id, session_id AS "sessionId", identity_id AS "identityId", subject_type AS "subjectType", subject_id AS "subjectId",
      event_type AS "eventType", payload, prev_hash AS "prevHash", hash
    FROM audit_events WHERE session_id = ${sessionId}::uuid AND (${subjectId}::text IS NULL OR subject_id = ${subjectId}::text)
    ORDER BY id LIMIT ${limit}`;
  return rows.map(toEvent);
}
