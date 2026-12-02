import { useEffect, useRef } from "react";

const APK_URL = "https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk";

/** Phone frame on desktop; plain full-screen layout on small viewports (see style.css). */
export function PhonePreview({ view, isWelcome, dialog, guide, children }) {
  const screen = useRef(null);

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = 0;
  }, [view]);

  return (
    <div className="preview">
      <div className="preview-stage">
        {guide && <aside className="guide-panel" aria-label="Dica para esta etapa">{guide}</aside>}
        <div className={isWelcome ? "device device-welcome" : "device"}>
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
      </div>
      <a className="android-download" href={APK_URL}>
        <span className="android-download-icon" aria-hidden="true">↓</span>
        <span className="android-download-copy"><strong>App para Android</strong><small>Baixar APK mais recente</small></span>
      </a>
    </div>
  );
}
