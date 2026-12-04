"use client";
// Screens of the "Difícil" level (contracts v2). Pure presentational components with explicit props, to be wired
// into page.jsx. Data comes from the API actions in lib/dificil-api.mjs (recoveryStatus, gasLedger, auditTrail,
// custodyStatus). User-facing text avoids jargon: "registro público", "baixa das cotas", "taxa de rede paga pela Lina".
import { useEffect, useState } from "react";
import { formatBrl } from "./format";
import { Button } from "./screens";

function Row({ label, children }) {
  return <div className="row"><span>{label}</span><strong>{children}</strong></div>;
}

const shortDate = value => (value ? new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

/** Seconds left until `readyAt`, corrected by the server clock (`serverNow` from the API). */
function useCountdown(readyAt, serverNow) {
  const offset = serverNow ? serverNow - Date.now() : 0;
  const target = readyAt ? new Date(readyAt).getTime() : 0;
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((target - (Date.now() + offset)) / 1000)));
  useEffect(() => {
    if (!target) return undefined;
    const tick = () => setLeft(Math.max(0, Math.ceil((target - (Date.now() + offset)) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [target, offset]);
  return left;
}

const mmss = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * Luiza on the NEW device asks to recover her account.
 * Props: busy, error, onStart({ deviceLabel }) → calls recoveryBegin (+ recoveryRegisterDevice with the new passkey).
 */
export function RecoveryRequestScreen({ busy, error, onStart, defaultDeviceLabel = "Celular novo" }) {
  const [deviceLabel, setDeviceLabel] = useState(defaultDeviceLabel);
  return <section className="card recovery-card">
    <h2>Perdeu o celular?</h2>
    <p>Neste aparelho novo, crie uma confirmação nova (digital, rosto ou PIN). A sua pessoa de confiança vai conferir o pedido e aprovar.</p>
    <p>Suas cotas não saem da sua conta. Depois da aprovação existe um prazo de segurança em que o aparelho antigo ainda pode cancelar.</p>
    <label>Nome deste aparelho
      <input value={deviceLabel} maxLength={60} onChange={event => setDeviceLabel(event.target.value)} />
    </label>
    {error && <p role="alert">{error}</p>}
    <Button disabled={busy || !deviceLabel.trim()} onClick={() => onStart?.({ deviceLabel: deviceLabel.trim() })}>Pedir recuperação</Button>
  </section>;
}

/**
 * Trusted person reviews and approves. Props: recovery (from recoveryStatus, role "guardian"), busy, error,
 * onApprove() → recoveryChallenge { step: "approve" } → device signs → recoveryApprove.
 */
export function GuardianApprovalScreen({ recovery, busy, error, onApprove }) {
  if (!recovery) return null;
  return <section className="card recovery-card">
    <h2>Pedido de recuperação</h2>
    <p>{recovery.summary}</p>
    <Row label="Aparelho novo">{recovery.deviceLabel}</Row>
    <Row label="Pedido feito em">{shortDate(recovery.createdAt) || "agora"}</Row>
    <p>Só aprove se você falou com a pessoa e tem certeza de que foi ela que pediu.</p>
    {error && <p role="alert">{error}</p>}
    <Button disabled={busy} onClick={onApprove}>Aprovar com minha confirmação</Button>
  </section>;
}

/**
 * Security window. Props: recovery (state "waiting_delay", readyAt, serverNow, role), busy, error,
 * onCancel() (owner, OLD device: recoveryChallenge { step: "cancel" } → sign → recoveryCancel),
 * onFinalize() (after the countdown: recoveryFinalize).
 */
export function RecoveryWindowScreen({ recovery, busy, error, onCancel, onFinalize }) {
  const left = useCountdown(recovery?.readyAt, recovery?.serverNow);
  if (!recovery) return null;
  const owner = recovery.role === "owner";
  return <section className="card recovery-card">
    <h2>Prazo de segurança</h2>
    <p className="countdown" aria-live="polite">{left > 0 ? mmss(left) : "Prazo concluído"}</p>
    <p>{left > 0
      ? "A pessoa de confiança aprovou. Se não foi você que pediu, cancele agora pelo aparelho antigo."
      : "O prazo terminou. Já dá para ativar o aparelho novo."}</p>
    {recovery.startTxUrl && <p><a href={recovery.startTxUrl} target="_blank" rel="noreferrer">Conferir registro</a></p>}
    {error && <p role="alert">{error}</p>}
    {owner && left > 0 && <Button variant="secondary" disabled={busy} onClick={onCancel}>Não fui eu — cancelar</Button>}
    {left === 0 && <Button disabled={busy} onClick={onFinalize}>Ativar aparelho novo</Button>}
  </section>;
}

/** Recovery finished or cancelled. Props: recovery, balance (shares, optional), onDone(). */
export function RecoveryDoneScreen({ recovery, balance, onDone }) {
  if (!recovery) return null;
  const completed = recovery.state === "completed";
  return <section className="card recovery-card">
    <h2>{completed ? "Conta recuperada" : "Recuperação cancelada"}</h2>
    <p>{completed
      ? `Sua conta é a mesma${balance !== undefined ? ` e continua com ${balance} ${balance === 1 ? "cota" : "cotas"}` : ""}. Agora só o aparelho novo confirma operações; o antigo não funciona mais.`
      : "Nada mudou na sua conta. Só o seu aparelho atual continua confirmando operações."}</p>
    {(recovery.finalizeTxUrl || recovery.cancelTxUrl) && <p><a href={recovery.finalizeTxUrl ?? recovery.cancelTxUrl} target="_blank" rel="noreferrer">Conferir registro</a></p>}
    {onDone && <Button onClick={onDone}>Voltar para a carteira</Button>}
  </section>;
}

/** Audit trail timeline. Props: events (auditTrail.events), integrity (auditTrail.integrity), title. */
export function AuditTimeline({ events = [], integrity, title = "Histórico conferível" }) {
  return <section className="wallet-content activity">
    <h2>{title}</h2>
    {integrity && <p className="simulation-label">{integrity.valid ? "Histórico íntegro: cada passo está encadeado ao anterior." : "Atenção: o histórico não confere."}</p>}
    <ol className="audit-timeline">
      {events.map(event => <li key={event.id}>
        <strong>{event.label}</strong>
        <span>{shortDate(event.at)}</span>
        {event.data?.txUrl && <a href={event.data.txUrl} target="_blank" rel="noreferrer">Conferir registro</a>}
      </li>)}
    </ol>
  </section>;
}

/** "Taxa de rede paga pela Lina" card. Props: ledger (gasLedger response). */
export function SponsoredFeeCard({ ledger }) {
  if (!ledger) return null;
  const last = ledger.rows?.[0];
  return <section className="card notice">
    <h2>Taxa de rede paga pela Lina</h2>
    <p>Você não paga nada para registrar suas operações. A Lina cobre a taxa de rede.</p>
    {last && <Row label="Última operação">{formatBrl(Number(last.costBrl))} (valor ilustrativo)</Row>}
    <Row label="Operações cobertas">{ledger.totals?.count ?? 0}</Row>
    {ledger.policy?.remainingToday !== null && ledger.policy?.remainingToday !== undefined && <Row label="Restantes hoje">{ledger.policy.remainingToday} de {ledger.policy.perDay}</Row>}
    {last?.txUrl && <p><a href={last.txUrl} target="_blank" rel="noreferrer">Conferir registro</a></p>}
  </section>;
}

/** Custody step on the redemption receipt. Props: custody (custodyStatus response). */
export function CustodyVerificationStep({ custody }) {
  if (!custody) return null;
  return <section className="chain-receipt">
    <Row label="Pagamento">{custody.released ? "Pagamento liberado após conferência do registro público" : "Aguardando conferência do registro público"}</Row>
    {custody.released && <details>
      <summary>O que a Lina conferiu</summary>
      <ul>{custody.checks?.map(item => <li key={item.name}>{item.ok ? "✓" : "✗"} {item.name}</li>)}</ul>
      {custody.evidence?.txUrl && <a href={custody.evidence.txUrl} target="_blank" rel="noreferrer">Conferir registro da baixa das cotas</a>}
    </details>}
  </section>;
}
