import { useEffect, useRef } from "react";

/** A single independently stateful demo phone. */
export function PhonePreview({ profileId, ownerName, active, view, isWelcome, dialog, voiceHighlightAction, onBack, children }) {
  const screen = useRef(null);

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = 0;
  }, [view]);

  return (
    <>
        <div className="phone-name" aria-hidden="true">{profileId === "luiza" ? (ownerName || "Luiza Moya") : "Pessoa de confiança"}</div>
        <div className={`${isWelcome ? "device device-welcome" : "device"}${view === "create" ? " device-create" : ""}${active ? " device-active" : ""}`}>
          <span className="device-controls" aria-hidden="true"><i /><i /><i /></span>
          <div className="device-screen">
            <div className="device-status" aria-hidden="true">
              <span>9:41</span>
              <span className="device-island" />
              <span className="device-indicators"><i className="device-signal" /><i className="device-battery" /></span>
            </div>
            <main ref={screen} inert={Boolean(dialog)} data-voice-highlight={voiceHighlightAction || undefined} className={`phone view-${view}${isWelcome ? " welcome" : ""}`}>
              {children}
            </main>
            <nav className="device-nav" aria-label="Navegação do aparelho">
              <button type="button" className="device-nav-back" aria-label="Voltar" title="Voltar" disabled={!onBack} onClick={onBack || undefined}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 4.5v15L6 12z" /></svg>
              </button>
              <span className="device-nav-home" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6.5" /></svg></span>
              <span className="device-nav-recents" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5" /></svg></span>
            </nav>
            {dialog}
          </div>
        </div>
    </>
  );
}
