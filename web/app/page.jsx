"use client";

import { useEffect, useRef, useState } from "react";
import { MIN_QUANTITY, ORDER_STATE } from "../lib/orders.mjs";
import voiceCatalog from "../lib/voice-catalog.json" with { type: "json" };
import { PhonePreview } from "./phone-preview";
import { fetchWallet, INITIAL_WALLET, useDemoApi } from "./use-demo-api";
import { Button, IdentitySheet, Offer, Pix, Processing, Receipt, Redeem, RedemptionProgress, Transfer, Transferred, VoiceButton, Wallet, WalletLoading, Welcome } from "./screens";

const VIEW = {
  LOADING: "loading",
  WELCOME: "welcome",
  IDENTITY: "identity",
  WALLET: "wallet",
  OFFER: "offer",
  PIX: "pix",
  PROCESSING: "processing",
  RECEIPT: "receipt",
  REDEEM: "redeem",
  REDEEMED: "redeemed",
  TRANSFER: "transfer",
  TRANSFERRED: "transferred",
};

/** Screen that best represents an order in each state. */
const VIEW_BY_ORDER_STATE = {
  [ORDER_STATE.WAITING_PIX]: VIEW.PIX,
  [ORDER_STATE.PIX_RECEIVED]: VIEW.PROCESSING,
  [ORDER_STATE.REGISTERED]: VIEW.RECEIPT,
};

const WELCOME_VIEWS = [VIEW.WELCOME, VIEW.IDENTITY];
const BACK_TARGETS = { [VIEW.PIX]: VIEW.WALLET, [VIEW.OFFER]: VIEW.WALLET, [VIEW.REDEEM]: VIEW.WALLET, [VIEW.TRANSFER]: VIEW.WALLET };
function LinaPhone({ profileId, active }) {
  const [view, setView] = useState(VIEW.LOADING);
  const [wallet, setWallet] = useState(INITIAL_WALLET);
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [redeemQuantity, setRedeemQuantity] = useState(1);
  const [redemptionId, setRedemptionId] = useState(null);
  const [transferId, setTransferId] = useState(null);
  const [transferQuantity, setTransferQuantity] = useState(1);
  const [voiceState, setVoiceState] = useState("idle");
  const [voiceNotice, setVoiceNotice] = useState("");
  const recorderRef = useRef(null);
  const voiceStreamRef = useRef(null);
  const voiceAudioRef = useRef(null);
  const voiceTimerRef = useRef(null);
  const voiceNoticeTimerRef = useRef(null);
  const voiceStartedAtRef = useRef(0);
  const cancelVoiceRef = useRef(false);
  const welcomePlayedRef = useRef(false);
  const { busy, error, send } = useDemoApi(profileId);

  const order = wallet.orders.find(item => item.id === orderId);
  const redemption = wallet.redemptions.find(item => item.id === redemptionId);
  const transferReceiver = wallet.profile?.id === "guardian" ? "Luiza Moya" : "Pessoa de confiança";
  const orderCode = order?.id.slice(0, 8).toUpperCase();
  const isWelcome = WELCOME_VIEWS.includes(view);
  const goTo = target => () => setView(target);

  useEffect(() => {
    fetchWallet(profileId).then(data => {
      if (data) setWallet(data);
      setView(data?.signedIn ? VIEW.WALLET : VIEW.WELCOME);
    });
  }, [profileId]);

  useEffect(() => {
    const refreshOtherWallet = event => {
      if (event.detail?.profileId === profileId) return;
      fetchWallet(profileId).then(data => {
        if (data?.signedIn) setWallet(data);
        else {
          setWallet(INITIAL_WALLET);
          setOrderId(null);
          setRedemptionId(null);
          setView(VIEW.WELCOME);
        }
      });
    };
    window.addEventListener("lina:wallet-updated", refreshOtherWallet);
    return () => window.removeEventListener("lina:wallet-updated", refreshOtherWallet);
  }, [profileId]);

  useEffect(() => {
    cancelVoiceRef.current = true;
    window.clearTimeout(voiceTimerRef.current);
    window.clearTimeout(voiceNoticeTimerRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    voiceStreamRef.current?.getTracks().forEach(track => track.stop());
    voiceStreamRef.current = null;
    voiceAudioRef.current?.pause();
    voiceAudioRef.current = null;
    setVoiceState("idle");
    setVoiceNotice("");
  }, [view, active]);

  useEffect(() => {
    if (active && view === VIEW.WALLET && !welcomePlayedRef.current) {
      welcomePlayedRef.current = true;
      cancelVoiceRef.current = false;
      playVoiceAnswer("wallet_help");
    }
  }, [view, active]);

  /** Runs an order action on the server and, on success, shows `nextView`. */
  async function act(action, nextView, extra = {}) {
    if (action === "signIn") setView(VIEW.LOADING);
    const data = await send({ action, orderId, ...extra });
    if (!data) {
      if (action === "signIn") setView(VIEW.IDENTITY);
      return;
    }
    setWallet(data);
    if (data.orderId) setOrderId(data.orderId);
    setView(nextView);
  }

  function openOrder(item) {
    setOrderId(item.id);
    setQuantity(item.quantity);
    setView(VIEW_BY_ORDER_STATE[item.state]);
  }

  function reviewRedeem() {
    setRedeemQuantity(Math.max(MIN_QUANTITY, Math.min(wallet.balance, wallet.dailyLimit?.remaining ?? 5)));
    setRedemptionId(crypto.randomUUID());
    setView(VIEW.REDEEM);
  }

  /** A new quantity is a new authorization, so it gets a new redemption id. */
  function changeRedeemQuantity(value) {
    setRedeemQuantity(value);
    setRedemptionId(crypto.randomUUID());
  }

  async function authorizeRedeem() {
    const data = await send({ action: "redeem", redemptionId, quantity: redeemQuantity });
    if (!data) return;
    setWallet(data);
    setView(VIEW.REDEEMED);
  }

  async function advanceRedemption() {
    const data = await send({ action: "continueRedemption", redemptionId });
    if (data) setWallet(data);
  }

  async function cancelCurrentRedemption() {
    const data = await send({ action: "cancelRedemption", redemptionId });
    if (data) setWallet(data);
  }

  function reviewTransfer() {
    setTransferQuantity(Math.min(wallet.balance, wallet.dailyLimit?.remaining ?? 5) || 1);
    setTransferId(crypto.randomUUID());
    setView(VIEW.TRANSFER);
  }

  async function authorizeTransfer() {
    const toIdentity = wallet.profile?.id === "guardian" ? "luiza" : "guardian";
    const data = await send({ action: "transfer", transferId, quantity: transferQuantity, toIdentity });
    if (!data) return;
    setWallet(data);
    setView(VIEW.TRANSFERRED);
  }

  async function startRecovery() {
    const data = await send({ action: "startRecovery", deviceLabel: "Outro aparelho" });
    if (data) setWallet(data);
  }

  async function recoveryAction(action) {
    const data = await send({ action, recoveryId: wallet.recovery?.id });
    if (data) setWallet(data);
  }

  async function signOut() {
    const result = await send({ action: "signOut" });
    if (!result) return;
    setWallet(INITIAL_WALLET);
    setOrderId(null);
    setRedemptionId(null);
    welcomePlayedRef.current = false;
    setView(VIEW.WELCOME);
  }

  function playVoiceAnswer(audioId, transcript = "") {
    const answer = voiceCatalog.find(item => item.id === audioId) || voiceCatalog.find(item => item.id === "fallback");
    if (!answer || cancelVoiceRef.current) return;
    const audio = new Audio(`/voice/${answer.id}.mp3`);
    window.clearTimeout(voiceNoticeTimerRef.current);
    voiceAudioRef.current = audio;
    setVoiceState("speaking");
    setVoiceNotice(`${transcript ? `Ouvi: ${transcript}. ` : ""}${answer.text} Voz gerada por IA.`);
    voiceNoticeTimerRef.current = window.setTimeout(() => setVoiceNotice(""), 9000);
    audio.onended = () => {
      voiceAudioRef.current = null;
      setVoiceState("idle");
    };
    audio.onerror = () => {
      voiceAudioRef.current = null;
      setVoiceState("idle");
    };
    audio.play().catch(() => setVoiceState("idle"));
  }

  async function sendVoiceQuestion(blob, durationSeconds, screen) {
    if (cancelVoiceRef.current) return;
    setVoiceState("processing");
    setVoiceNotice("Entendendo sua pergunta…");
    const form = new FormData();
    const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    form.append("audio", blob, `pergunta.${extension}`);
    form.append("screen", screen);
    form.append("durationSeconds", String(durationSeconds));
    try {
      const response = await fetch("/api/voice", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "A ajuda por voz está indisponível agora.");
      if (!cancelVoiceRef.current) playVoiceAnswer(result.audioId, result.transcript);
    } catch (error) {
      if (!cancelVoiceRef.current) {
        setVoiceState("idle");
        setVoiceNotice(error.message || "A ajuda por voz está indisponível agora. Tente novamente.");
      }
    }
  }

  async function startVoiceQuestion() {
    cancelVoiceRef.current = false;
    if (voiceState === "speaking") {
      voiceAudioRef.current?.pause();
      voiceAudioRef.current = null;
      setVoiceState("idle");
      return;
    }
    if (voiceState === "listening") {
      window.clearTimeout(voiceTimerRef.current);
      recorderRef.current?.stop();
      return;
    }
    if (voiceState !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      playVoiceAnswer("fallback");
      return;
    }

    const screen = view === VIEW.PIX ? "pix_waiting"
      : view === VIEW.PROCESSING ? "pix_received"
        : view === VIEW.RECEIPT ? "receipt"
          : view === VIEW.OFFER ? "offer"
            : view === VIEW.REDEEM ? "redeem"
              : view === VIEW.REDEEMED ? "redeem_progress"
                : view === VIEW.TRANSFER ? "transfer"
                  : view === VIEW.TRANSFERRED ? "transferred"
                    : view === VIEW.WALLET ? "wallet" : "welcome";
    setVoiceState("processing");
    setVoiceNotice("Preparando o microfone…");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (cancelVoiceRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      voiceStreamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        voiceStreamRef.current = null;
        recorderRef.current = null;
        if (cancelVoiceRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        const duration = Math.min(9, (performance.now() - voiceStartedAtRef.current) / 1000);
        if (duration < 0.35 || blob.size < 100) {
          playVoiceAnswer("fallback");
          return;
        }
        void sendVoiceQuestion(blob, duration, screen);
      };
      recorder.start(200);
      voiceStartedAtRef.current = performance.now();
      setVoiceState("listening");
      setVoiceNotice("Ouvindo… o áudio será enviado à OpenAI para transcrição.");
      voiceTimerRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 8000);
    } catch {
      setVoiceState("idle");
      setVoiceNotice("Microfone não disponível. Use os botões da tela.");
    }
  }

  function openRedemption(item) {
    setRedemptionId(item.id);
    setView(VIEW.REDEEMED);
  }

  function startPurchase() {
    setQuantity(1);
    setView(VIEW.OFFER);
  }

  const screenTitle = {
    [VIEW.LOADING]: "Minha carteira",
    [VIEW.WALLET]: "Minha carteira",
    [VIEW.OFFER]: "Compra",
    [VIEW.PIX]: "Pagamento",
    [VIEW.PROCESSING]: `Pedido ${orderCode}`,
    [VIEW.RECEIPT]: "Compra concluída",
    [VIEW.REDEEM]: "Resgate",
    [VIEW.REDEEMED]: "Resgate",
    [VIEW.TRANSFER]: "Transferência",
    [VIEW.TRANSFERRED]: "Transferência",
  }[view];
  const backTarget = BACK_TARGETS[view];
  const voice = view !== VIEW.LOADING && <VoiceButton state={voiceState} onClick={startVoiceQuestion} />;

  const dialog = view === VIEW.IDENTITY && (
    <IdentitySheet busy={busy} error={error} identityName={profileId === "luiza" ? "Luiza Moya" : "Pessoa de confiança"} voice={voice} voiceNotice={voiceNotice}
      onCancel={goTo(VIEW.WELCOME)} onConfirm={() => act("signIn", VIEW.WALLET)} />
  );

  return (
    <PhonePreview profileId={profileId} active={active} view={view} isWelcome={isWelcome} dialog={dialog || null}>
      {screenTitle && <header className={`screen-label${backTarget ? " has-back" : ""}`}>
        {backTarget && <Button variant="back" aria-label="Voltar" onClick={goTo(backTarget)}>‹</Button>}
        <span>{screenTitle}</span>
        {view !== VIEW.WALLET && voice}
      </header>}
      {voiceNotice && !dialog && <div className="voice-notice" role="status" aria-live="polite" aria-atomic="true">{voiceNotice}</div>}
      {error && !dialog && <p role="alert" className="screen-alert">{error}</p>}
      {view === VIEW.LOADING && busy && <WalletLoading profileId={profileId} />}
      {isWelcome && view === VIEW.WELCOME && <Welcome busy={busy} profileId={profileId} onContinue={() => setView(VIEW.IDENTITY)} voice={voice} />}
      {view === VIEW.WALLET && (
        <Wallet wallet={wallet} busy={busy} onInvest={startPurchase} onOpenOrder={openOrder} onReviewRedeem={reviewRedeem} onReviewTransfer={reviewTransfer}
          onOpenRedemption={openRedemption} onStartRecovery={startRecovery}
          onApproveRecovery={() => recoveryAction("approveRecovery")} onCancelRecovery={() => recoveryAction("cancelRecovery")}
          onCompleteRecovery={() => recoveryAction("completeRecovery")} onSignOut={signOut} voice={voice} />
      )}
      {view === VIEW.OFFER && (
        <Offer quantity={quantity} chainMode={wallet.chainMode} busy={busy} onQuantityChange={setQuantity} onCreateOrder={() => act("create", VIEW.PIX, { quantity })} />
      )}
      {view === VIEW.PIX && order && (
        <Pix order={order} orderCode={orderCode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} onPay={() => act("pay", VIEW.PROCESSING)} />
      )}
      {view === VIEW.PROCESSING && order && (
        <Processing order={order} chainMode={wallet.chainMode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} onCheckRegistration={() => act("register", VIEW.RECEIPT)} />
      )}
      {view === VIEW.RECEIPT && order && <Receipt order={order} orderCode={orderCode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
      {view === VIEW.REDEEM && (
        <Redeem balance={wallet.balance} quantity={redeemQuantity} dailyLimit={wallet.dailyLimit} pixDestination={wallet.profile?.pixDestination ?? "Conta demonstrativa"} chainMode={wallet.chainMode}
          busy={busy} onQuantityChange={changeRedeemQuantity} onAuthorize={authorizeRedeem} />
      )}
      {view === VIEW.REDEEMED && redemption && <RedemptionProgress redemption={redemption} chainMode={wallet.chainMode} busy={busy} onAdvance={advanceRedemption} onCancel={cancelCurrentRedemption} onViewWallet={goTo(VIEW.WALLET)} />}
      {view === VIEW.TRANSFER && <Transfer balance={wallet.balance} quantity={transferQuantity} receiver={transferReceiver} dailyLimit={wallet.dailyLimit} chainMode={wallet.chainMode} busy={busy}
        onQuantityChange={setTransferQuantity} onAuthorize={authorizeTransfer} />}
      {view === VIEW.TRANSFERRED && <Transferred quantity={transferQuantity} receiver={transferReceiver} chainMode={wallet.chainMode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
    </PhonePreview>
  );
}

export default function Lina() {
  const [activeProfile, setActiveProfile] = useState("luiza");
  return <div className="preview">
    <div className="phone-tabs" role="tablist" aria-label="Aparelhos da demonstração">
      <button type="button" role="tab" aria-controls="phone-luiza" aria-selected={activeProfile === "luiza"} onClick={() => setActiveProfile("luiza")}>Luiza Moya</button>
      <button type="button" role="tab" aria-controls="phone-guardian" aria-selected={activeProfile === "guardian"} onClick={() => setActiveProfile("guardian")}>Pessoa de confiança</button>
    </div>
    <div className="phone-stage">
      <section id="phone-luiza" role="tabpanel" aria-label="Aparelho da Luiza" className={`phone-unit${activeProfile === "luiza" ? " phone-active" : ""}`}>
        <LinaPhone profileId="luiza" active={activeProfile === "luiza"} />
      </section>
      <section id="phone-guardian" role="tabpanel" aria-label="Aparelho da pessoa de confiança" className={`phone-unit${activeProfile === "guardian" ? " phone-active" : ""}`}>
        <LinaPhone profileId="guardian" active={activeProfile === "guardian"} />
      </section>
    </div>
    <a className="android-download" href="https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk">
      <span className="android-download-icon" aria-hidden="true">↓</span>
      <span className="android-download-copy"><strong>App para Android</strong><small>Baixar APK mais recente</small></span>
    </a>
  </div>;
}
