"use client";

import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Fragment, useEffect, useRef, useState } from "react";
import { formatBrl, sharesLabel } from "./format";

export const SPRING = { type: "spring", stiffness: 260, damping: 28, mass: 0.9 };
const SOFT_SPRING = { type: "spring", stiffness: 170, damping: 22 };

/** Last balance each profile showed, so a new balance counts up from the old one. */
const shownBalances = new Map();

/** A share balance that counts from the last value shown to the current one. */
export function CountUp({ value, profileKey = "default", format = sharesLabel }) {
  const reduce = useReducedMotion();
  const from = shownBalances.has(profileKey) ? shownBalances.get(profileKey) : value;
  const [display, setDisplay] = useState(from);
  useEffect(() => {
    shownBalances.set(profileKey, value);
    if (reduce || from === value) { setDisplay(value); return undefined; }
    const controls = animate(from, value, { duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.25, onUpdate: latest => setDisplay(Math.round(latest)) });
    return () => controls.stop();
  }, [value, profileKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="count-up" aria-label={format(value)}><span aria-hidden="true">{format(display)}</span></span>;
}

const PIX_STEPS = ["Pix aguardando", "Pix recebido", "Cotas registradas"];

/** Pix aguardando → Pix recebido → cotas registradas. `stage` is the step currently reached (0–2). */
export function PixStepper({ stage }) {
  const reduce = useReducedMotion();
  // Stage 0: waiting for the Pix. Stage 1: Pix received, registration next. Stage 2: shares registered.
  const done = index => stage > 0 && index <= stage;
  const current = PIX_STEPS.findIndex((_, index) => !done(index));
  return <div className="pix-stepper" data-stage={stage}>
    <p className="visually-hidden" role="status" aria-live="polite">Situação do pedido: {PIX_STEPS[stage]}</p>
    <ol aria-hidden="true">
      {PIX_STEPS.map((step, index) => {
        const isDone = done(index);
        const isCurrent = index === current;
        return <li key={step} className={isDone ? "is-done" : isCurrent ? "is-current" : "is-next"}>
          <span className="pix-step-dot">
            <AnimatePresence initial={false}>
              {isDone && <motion.svg key="check" viewBox="0 0 24 24" initial={reduce ? false : { scale: 0.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                transition={{ ...SOFT_SPRING, delay: reduce ? 0 : 0.15 + index * 0.12 }}>
                <motion.path d="M5 12.5l4.2 4.2L19 7" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: reduce ? 0 : 0.25 + index * 0.12 }} />
              </motion.svg>}
            </AnimatePresence>
          </span>
          <span className="pix-step-label">{step}</span>
          {index < 2 && <span className="pix-step-track"><motion.i initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: done(index + 1) ? 1 : 0 }}
            transition={{ duration: 0.55, ease: [0.65, 0, 0.35, 1], delay: reduce ? 0 : 0.1 + index * 0.18 }} /></span>}
        </li>;
      })}
    </ol>
  </div>;
}

/** Simulated fingerprint for the ready-made demo profiles. The server signs while it plays. */
export function BiometricSheet({ state, summary }) {
  const reduce = useReducedMotion();
  return <AnimatePresence>
    {state && <motion.div className="bio-overlay" key="bio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }}>
      <motion.section className="bio-sheet" role="dialog" aria-modal="true" aria-labelledby="bio-title" aria-describedby="bio-detail"
        initial={reduce ? { opacity: 0 } : { y: "100%" }} animate={reduce ? { opacity: 1 } : { y: 0 }} exit={reduce ? { opacity: 0 } : { y: "100%" }} transition={SPRING}>
        <span className="sheet-handle" aria-hidden="true" />
        <h2 id="bio-title">{state === "done" ? "Confirmado" : "Confirme com a digital"}</h2>
        {summary && <dl className="bio-summary" id="bio-detail">
          {summary.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        <div className={`bio-print is-${state}`} aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <g className="bio-ridges">
              <path d="M20 46c-2-5-3-10-3-15a15 15 0 0 1 30 0c0 4 0 8-1 12" />
              <path d="M25 50c-2-5-3-12-3-19a10 10 0 0 1 20 0c0 6-1 12-3 17" />
              <path d="M32 52c-2-6-3-13-3-21a3 3 0 0 1 6 0c0 7 1 13 3 18" />
              <path d="M14 38c-1-3-1-5-1-7a19 19 0 0 1 33-13" />
              <path d="M50 24c1 2 1 5 1 7 0 6-1 11-2 15" />
            </g>
            {state === "done" && <motion.path className="bio-check" d="M20 33l8 8 16-17" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3 }} />}
          </svg>
          {state === "scanning" && !reduce && <span className="bio-scan" />}
        </div>
        <p className="bio-note" role="status" aria-live="assertive">{state === "done" ? "Assinatura conferida pela Lina." : "Demonstração: a digital é simulada e a Lina assina por este perfil."}</p>
      </motion.section>
    </motion.div>}
  </AnimatePresence>;
}

/** Large kinetic caption next to the phone on desktop: each word rises into place. */
export function KineticCaption({ eyebrow, text }) {
  const reduce = useReducedMotion();
  return <div className="kinetic-caption" aria-hidden="true">
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={text} initial="hidden" animate="shown" exit="gone">
        {eyebrow && <motion.span className="kinetic-eyebrow" variants={{ hidden: { opacity: 0, y: reduce ? 0 : 10 }, shown: { opacity: 1, y: 0 }, gone: { opacity: 0 } }} transition={{ duration: 0.3 }}>{eyebrow}</motion.span>}
        <p>
          {text.split(" ").map((word, index) => <Fragment key={`${word}-${index}`}>
            {index > 0 && " "}
            <span className="kinetic-word">
              <motion.span variants={{ hidden: { y: reduce ? 0 : "110%", opacity: reduce ? 0 : 1 }, shown: { y: 0, opacity: 1 }, gone: { y: reduce ? 0 : "-110%", opacity: reduce ? 0 : 1 } }}
                transition={{ ...SPRING, delay: reduce ? 0 : 0.05 + index * 0.06 }}>{word}</motion.span>
            </span>
          </Fragment>)}
        </p>
      </motion.div>
    </AnimatePresence>
  </div>;
}

export const BANK_NAME = "Banco Aurora";
const BANK_START_BALANCE = 2840;

/** Fictional checking-account balance: spends what Luiza paid by Pix and adds the redemption Pix she received. */
export function bankBalance(wallet) {
  const paid = (wallet.orders ?? []).filter(order => order.state !== "waiting_pix").reduce((sum, order) => sum + order.quantity * 50, 0);
  const received = (wallet.redemptions ?? []).filter(item => ["pix_credited", "finalized"].includes(item.state)).reduce((sum, item) => sum + (item.valueBrl ?? 0) / 100, 0);
  return BANK_START_BALANCE - paid + received;
}

function BankLogo() {
  return <span className="bank-logo" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M5 22a11 11 0 0 1 22 0z" /><path d="M16 5v4M6.5 9.5l2.8 2.8M25.5 9.5l-2.8 2.8M2 22h28" /></svg></span>;
}

function BankBalanceValue({ value, from }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(from ?? value);
  useEffect(() => {
    if (reduce || from === undefined || from === value) { setDisplay(value); return undefined; }
    const controls = animate(from, value, { duration: 1.2, delay: 0.5, ease: [0.16, 1, 0.3, 1], onUpdate: setDisplay });
    return () => controls.stop();
  }, [value, from, reduce]);
  return <strong className="bank-balance-value" aria-label={formatBrl(value)}><span aria-hidden="true">{formatBrl(Math.round(display * 100) / 100)}</span></strong>;
}

/**
 * A fictional bank app ("Banco Aurora") for the simulated Pix. `mode` "pay" shows the Pix to Lina and its
 * confirmation; "payout" shows the redemption Pix arriving and the new balance.
 */
export function BankApp({ mode, amount, orderCode, balance, balanceBefore, payer, busy, error, onConfirm, onBack }) {
  const confirmRef = useRef(null);
  const reduce = useReducedMotion();
  const pay = mode === "pay";
  return <div className="bank-app">
    <header className="bank-top">
      <BankLogo /><span className="bank-name">{BANK_NAME}</span><span className="bank-fiction">fictício</span>
    </header>
    <section className="bank-balance-card">
      <span>Saldo em conta</span>
      <BankBalanceValue value={balance} from={balanceBefore} />
      <small>{payer}</small>
    </section>
    {pay ? <>
      <h1 className="bank-title">Pix para Lina</h1>
      <motion.section className="bank-pix-card" initial={reduce ? false : { y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING, delay: 0.25 }}>
        <span className="bank-label">Valor</span>
        <strong className="bank-amount">{formatBrl(amount)}</strong>
        <dl>
          <div><dt>Para</dt><dd>Lina Investimentos (demonstração)</dd></div>
          <div><dt>Pedido</dt><dd>{orderCode}</dd></div>
          <div><dt>Tipo</dt><dd>Pix copia e cola</dd></div>
        </dl>
      </motion.section>
      {error && <p role="alert" className="bank-alert">{error}</p>}
      <p className="bank-disclaimer">Banco fictício. Nenhum dinheiro real é movimentado.</p>
      <footer>
        <button ref={confirmRef} type="button" className="bank-primary" data-voice-action="confirm-pix" disabled={busy} onClick={onConfirm}>{busy ? "Enviando Pix…" : `Pagar ${formatBrl(amount)}`}</button>
        <button type="button" className="bank-secondary" disabled={busy} onClick={onBack}>Voltar para a Lina</button>
      </footer>
    </> : <>
      <h1 className="bank-title">Pix recebido</h1>
      <motion.section className="bank-pix-card bank-incoming" initial={reduce ? false : { y: -24, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ ...SPRING, delay: 0.2 }}>
        <span className="bank-label">Entrada</span>
        <strong className="bank-amount">+ {formatBrl(amount)}</strong>
        <dl>
          <div><dt>De</dt><dd>Lina Investimentos (demonstração)</dd></div>
          <div><dt>Motivo</dt><dd>Resgate de cotas</dd></div>
        </dl>
      </motion.section>
      <p className="bank-disclaimer">Banco fictício. Pix simulado; nenhum dinheiro real é movimentado.</p>
      <footer><button type="button" className="bank-primary" onClick={onBack}>Voltar para a Lina</button></footer>
    </>}
  </div>;
}
