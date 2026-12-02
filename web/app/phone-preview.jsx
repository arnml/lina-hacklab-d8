import { useEffect, useRef } from "react";

/** A single independently stateful demo phone. */
export function PhonePreview({ profileId, active, view, isWelcome, dialog, guide, children }) {
  const screen = useRef(null);

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = 0;
  }, [view]);

  return (
    <>
        <div className="phone-name" aria-hidden="true">{profileId === "luiza" ? "Luiza Moya" : "Pessoa de confiança"}</div>
        {guide && <aside className="guide-panel" aria-label={`Dica para ${profileId === "luiza" ? "Luiza" : "pessoa de confiança"}`}>{guide}</aside>}
        <div className={`${isWelcome ? "device device-welcome" : "device"}${active ? " device-active" : ""}`}>
          <span className="device-controls" aria-hidden="true"><i /><i /><i /></span>
          <div className="device-screen">
            <div className="device-status" aria-hidden="true">
              <span>9:41</span>
              <span className="device-island" />
              <span className="device-indicators"><i className="device-signal" /><i className="device-battery" /></span>
            </div>
            <main ref={screen} inert={Boolean(dialog)} className={`phone view-${view}${isWelcome ? " welcome" : ""}`}>{children}</main>
            <div className="device-home" aria-hidden="true"><span /></div>
            {dialog}
          </div>
        </div>
    </>
  );
}
