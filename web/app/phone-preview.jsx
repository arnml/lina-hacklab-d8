import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { KineticCaption, SPRING } from "./motion-parts";

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));

/**
 * A single independently stateful demo phone. `context` is the app on screen ("lina" or "bank"): changing it
 * turns the device in 3D on desktop (a slide on small screens, a cut with reduced motion) and swaps the app
 * while the device is edge-on. Screens inside one app change with a spring slide.
 */
export function PhonePreview({ profileId, ownerName, active, view, context = "lina", isWelcome, voiceHighlightAction, onBack, caption, announce, overlay, children }) {
  const screen = useRef(null);
  const device = useRef(null);
  const reduce = useReducedMotion();
  const [shownContext, setShownContext] = useState(context);
  const [turning, setTurning] = useState(false);
  const frozen = useRef(null);
  const interacted = useRef(false);
  if (context === shownContext) frozen.current = { children, view, isWelcome };
  const shown = frozen.current;

  const shownRef = useRef(shownContext);
  shownRef.current = shownContext;
  useEffect(() => {
    if (context === shownRef.current || !device.current) return undefined;
    let cancelled = false;
    const element = device.current;
    const toBank = context === "bank";
    (async () => {
      setTurning(true);
      const small = window.matchMedia("(max-width: 500px)").matches;
      if (reduce) {
        flushSync(() => setShownContext(context));
      } else if (small) {
        await animate(element, { x: toBank ? "-24%" : "24%", opacity: 0 }, { duration: 0.2, ease: [0.4, 0, 1, 1] });
        if (cancelled) return;
        flushSync(() => setShownContext(context));
        await nextFrame();
        await animate(element, { x: [toBank ? "24%" : "-24%", "0%"], opacity: [0, 1] }, SPRING);
      } else {
        const turn = toBank ? -1 : 1;
        await animate(element, { rotateY: 90 * turn, scale: 0.9, y: -14 }, { duration: 0.34, ease: [0.55, 0, 0.85, 0.35] });
        if (cancelled) return;
        flushSync(() => setShownContext(context));
        await nextFrame();
        await animate(element, { rotateY: [-90 * turn, 0], scale: [0.9, 1], y: [-14, 0] }, { type: "spring", stiffness: 120, damping: 16, mass: 1 });
      }
      setTurning(false);
    })();
    return () => { cancelled = true; };
  }, [context, reduce]);

  useEffect(() => {
    const mark = () => { interacted.current = true; };
    window.addEventListener("pointerdown", mark, { once: true });
    window.addEventListener("keydown", mark, { once: true });
    return () => { window.removeEventListener("pointerdown", mark); window.removeEventListener("keydown", mark); };
  }, []);

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = 0;
    if (!interacted.current) return undefined;
    // After the person acts, move focus to the new screen's heading so keyboard and screen-reader users land on the change.
    const timer = window.setTimeout(() => {
      const heading = screen.current?.querySelector("h1");
      const current = document.activeElement;
      if (!heading || (current && current !== document.body && current.isConnected && !current.disabled && screen.current.contains(current))) return;
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }, reduce ? 0 : 380);
    return () => window.clearTimeout(timer);
  }, [shown.view, shownContext, reduce]);

  const bank = shownContext === "bank";
  const deviceClass = ["device", shown.isWelcome && !bank ? "device-welcome" : "", shown.view === "create" ? "device-create" : "", bank ? "device-bank" : "", active ? "device-active" : ""].filter(Boolean).join(" ");
  return (
    <div className="phone-scene">
      {caption && <KineticCaption eyebrow={caption.eyebrow} text={caption.text} />}
      <div className="phone-name" aria-hidden="true">
        {bank ? <span className="phone-app-pill is-bank">App do banco · fictício</span> : profileId === "luiza" ? (ownerName || "Luiza Moya") : "Pessoa de confiança"}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announce}</p>
      <motion.div ref={device} className={deviceClass} data-turning={turning || undefined}>
        <span className="device-controls" aria-hidden="true"><i /><i /><i /></span>
        <span className="device-glare" aria-hidden="true" />
        <div className="device-screen">
          <div className="device-status" aria-hidden="true">
            <span>9:41</span>
            <span className="device-island" />
            <span className="device-indicators"><i className="device-signal" /><i className="device-battery" /></span>
          </div>
          <main ref={screen} data-voice-highlight={voiceHighlightAction || undefined} className={`phone view-${shown.view}${shown.isWelcome && !bank ? " welcome" : ""}${bank ? " bank" : ""}`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={`${shownContext}:${shown.view}`} className="screen-pane"
                initial={reduce || turning ? { opacity: 1 } : { opacity: 0, x: 28, scale: 0.985 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={reduce || turning ? { opacity: 1 } : { opacity: 0, x: -18, transition: { duration: 0.13, ease: [0.4, 0, 1, 1] } }}
                transition={SPRING}>
                {shown.children}
              </motion.div>
            </AnimatePresence>
          </main>
          <nav className="device-nav" aria-label="Navegação do aparelho">
            <button type="button" className="device-nav-back" aria-label="Voltar" title="Voltar" disabled={!onBack || bank} onClick={onBack || undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 4.5v15L6 12z" /></svg>
            </button>
            <span className="device-nav-home" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6.5" /></svg></span>
            <span className="device-nav-recents" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" /></svg></span>
          </nav>
          {overlay}
        </div>
      </motion.div>
      <span className="device-floor" aria-hidden="true" />
    </div>
  );
}
