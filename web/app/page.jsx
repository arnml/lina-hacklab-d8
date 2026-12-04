"use client";

import { useEffect, useRef, useState } from "react";
import { MIN_QUANTITY, ORDER_STATE } from "../lib/orders.mjs";
import voiceCatalog from "../lib/voice-catalog.json" with { type: "json" };
import { PhonePreview } from "./phone-preview";
import { fetchWallet, INITIAL_WALLET, useDemoApi } from "./use-demo-api";
import { ActionLoading, Button, Offer, Pix, Processing, Receipt, Redeem, RedemptionProgress, Transfer, Transferred, VoiceButton, Wallet, WalletLoading, Welcome, CreateWallet } from "./screens";

const VIEW = {
  LOADING: "loading",
  ACTION_LOADING: "action-loading",
  WELCOME: "welcome",
  CREATE: "create",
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

const WELCOME_VIEWS = [VIEW.WELCOME, VIEW.CREATE];
const BACK_TARGETS = { [VIEW.PIX]: VIEW.WALLET, [VIEW.OFFER]: VIEW.WALLET, [VIEW.REDEEM]: VIEW.WALLET, [VIEW.TRANSFER]: VIEW.WALLET };
const VOICE_ACTIONS = {
  wallet_help: "holdings",
  wallet_buy_help: "buy",
  wallet_pending: "pending",
  wallet_redeem_help: "redeem",
  wallet_transfer_help: "transfer",
  purchase_offer: "generate-pix",
  pix_waiting: "confirm-pix",
  pix_received: "register-shares",
  redeem_review: "authorize-redemption",
  redeem_active: "continue-redemption",
  transfer_review: "authorize-transfer",
  welcome_new: "create-wallet",
  welcome_back: "continue-wallet",
};
// Brilho só no trecho do áudio em que o botão é citado (segundos). Sem entrada aqui, brilha durante todo o áudio.
const VOICE_CUES = {
  wallet_help_buy: [{ action: "holdings", from: 3.1, to: 5.8 }, { action: "buy", from: 7.4, to: 8.5 }],
  wallet_created: [{ action: "buy", from: 4.2, to: 5.2 }],
  wallet_buy_help: [{ action: "buy", from: 1.7, to: 2.7 }],
  wallet_pending: [{ action: "pending", from: 2.7, to: 4.2 }, { action: "buy", from: 6.5, to: 7.7 }],
};

/** Set by "Sair": the wallet stays on this device, but the welcome screen asks the person to continue. */
const LOCKED_KEY = "lina:locked";

function voiceScreenFor(view) {
  return ({
    [VIEW.PIX]: "pix_waiting", [VIEW.PROCESSING]: "pix_received", [VIEW.RECEIPT]: "receipt",
    [VIEW.OFFER]: "offer", [VIEW.REDEEM]: "redeem", [VIEW.REDEEMED]: "redeem_progress",
    [VIEW.TRANSFER]: "transfer", [VIEW.TRANSFERRED]: "transferred", [VIEW.WALLET]: "wallet",
  })[view] || null;
}

function voiceContextFor(view, wallet, redemption) {
  if (view === VIEW.WALLET) {
    const pending = wallet.orders.some(order => order.state === ORDER_STATE.WAITING_PIX || order.state === ORDER_STATE.PIX_RECEIVED);
    const canBuy = wallet.chainMode !== "invalid" && !(wallet.profile?.id === "guardian" && wallet.chainMode === "sepolia");
    const canManage = wallet.balance > 0 && wallet.dailyLimit?.remaining > 0 && (wallet.chainMode === "simulation" || wallet.chainMode === "sepolia");
    return pending ? canManage ? "wallet_pending_holdings" : "wallet_pending"
      : canBuy ? canManage ? "wallet_buy_holdings" : "wallet_buy"
        : canManage ? "wallet_holdings" : "wallet_general";
  }
  if (view === VIEW.REDEEMED) return `redeem_${redemption?.state || "unknown"}`;
  return ({
    [VIEW.OFFER]: "offer", [VIEW.PIX]: "pix_waiting", [VIEW.PROCESSING]: "pix_received",
    [VIEW.RECEIPT]: "receipt", [VIEW.REDEEM]: "redeem_review", [VIEW.TRANSFER]: "transfer_review",
    [VIEW.TRANSFERRED]: "transfer_done",
  })[view] || null;
}

function LinaPhone({ profileId, active, ownerName, onOwnerName }) {
  const [view, setView] = useState(VIEW.LOADING);
  const [loadingOperation, setLoadingOperation] = useState(null);
  const [wallet, setWallet] = useState(INITIAL_WALLET);
  const [walletName, setWalletName] = useState("");
  const [locked, setLocked] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [redeemQuantity, setRedeemQuantity] = useState(1);
  const [redemptionId, setRedemptionId] = useState(null);
  const [transferId, setTransferId] = useState(null);
  const [transferQuantity, setTransferQuantity] = useState(1);
  const [voiceState, setVoiceState] = useState("idle");
  const [voiceHighlightAction, setVoiceHighlightAction] = useState(null);
  const [voiceNotice, setVoiceNotice] = useState("");
  const recorderRef = useRef(null);
  const voiceStreamRef = useRef(null);
  const voiceAudioRef = useRef(null);
  const voiceTimerRef = useRef(null);
  const voiceNoticeTimerRef = useRef(null);
  const voiceStartedAtRef = useRef(0);
  const cancelVoiceRef = useRef(false);
  const voiceContextRef = useRef(null);
  const welcomePlayedRef = useRef(false);
  const createdRef = useRef(false);
  const { busy, error, send } = useDemoApi(profileId);

  const order = wallet.orders.find(item => item.id === orderId);
  const redemption = wallet.redemptions.find(item => item.id === redemptionId);
  const transferReceiver = wallet.profile?.id === "guardian" ? (ownerName || "Luiza Moya") : "Pessoa de confiança";
  const orderCode = order?.id.slice(0, 8).toUpperCase();
  const isWelcome = WELCOME_VIEWS.includes(view);
  const savedName = locked ? wallet.profile?.displayName : null;
  const goTo = target => () => setView(target);
  voiceContextRef.current = { screen: voiceScreenFor(view), context: voiceContextFor(view, wallet, redemption) };

  useEffect(() => {
    if (profileId === "luiza" && wallet.profile?.displayName) onOwnerName?.(wallet.profile.displayName);
  }, [profileId, wallet.profile?.displayName, onOwnerName]);

  useEffect(() => {
    fetchWallet(profileId).then(data => {
      if (data) setWallet(data);
      // A locked wallet only counts while the session behind it is still valid.
      const isLocked = Boolean(data?.signedIn) && localStorage.getItem(LOCKED_KEY) === "1";
      setLocked(isLocked);
      setView(data?.signedIn && !isLocked ? VIEW.WALLET : VIEW.WELCOME);
    });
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
    setVoiceHighlightAction(null);
    setVoiceNotice("");
  }, [view, active]);

  useEffect(() => {
    if (active && view === VIEW.WALLET && wallet.profile && !welcomePlayedRef.current) {
      welcomePlayedRef.current = true;
      cancelVoiceRef.current = false;
      const created = createdRef.current;
      createdRef.current = false;
      playVoiceAnswer(created ? "wallet_created" : voiceContextFor(view, wallet, redemption).startsWith("wallet_pending") ? "wallet_pending" : voiceContextFor(view, wallet, redemption).startsWith("wallet_buy") ? "wallet_help_buy" : "wallet_help");
    }
  }, [view, active, wallet, redemption]);

  useEffect(() => {
    if (active && view === VIEW.CREATE) {
      cancelVoiceRef.current = false;
      playVoiceAnswer("create_wallet");
    }
  }, [view, active]);

  // Browsers often refuse audio before the first touch, so this greeting fails quietly.
  useEffect(() => {
    if (active && view === VIEW.WELCOME) {
      cancelVoiceRef.current = false;
      playVoiceAnswer(savedName ? "welcome_back" : "welcome_new", { silent: true });
    }
  }, [view, active]);

  /** Runs an order action on the server and, on success, shows `nextView`. */
  async function act(action, nextView, extra = {}) {
    const operation = {
      create: ["Gerando seu Pix", "Estamos preparando o código Pix do seu pedido."],
      pay: ["Confirmando seu Pix", "Estamos atualizando o pagamento do pedido."],
      register: ["Consultando o registro", "A rede está confirmando suas cotas. Isso pode levar até 1 minuto; você não precisa pagar de novo."],
    }[action];
    if (operation) {
      setLoadingOperation(operation);
      setView(VIEW.ACTION_LOADING);
    }
    const data = await send({ action, orderId, ...extra });
    if (!data) {
      if (operation) setView(action === "create" ? VIEW.OFFER : action === "pay" ? VIEW.PIX : VIEW.PROCESSING);
      setLoadingOperation(null);
      return;
    }
    setLoadingOperation(null);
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

  /** Shows the loading screen while a slow request runs; on failure the person goes back to `backView`. */
  async function withLoading(copy, backView, body) {
    setLoadingOperation(copy);
    setView(VIEW.ACTION_LOADING);
    const data = await body();
    setLoadingOperation(null);
    if (!data) setView(backView);
    return data;
  }

  async function createWallet(displayName) {
    const data = await withLoading(["Criando sua carteira", "Confirme com digital, rosto ou PIN para criar a chave da sua carteira."], VIEW.CREATE,
      () => send({ action: "createWallet", displayName, replaceExisting: locked }));
    if (!data) return;
    unlock();
    createdRef.current = true;
    welcomePlayedRef.current = false;
    setWallet(data);
    setView(VIEW.WALLET);
  }

  async function authorizeRedeem() {
    const data = await withLoading(["Reservando suas cotas", "Estamos confirmando sua autorização e reservando as cotas do resgate."], VIEW.REDEEM,
      () => send({ action: "redeem", redemptionId, quantity: redeemQuantity }));
    if (!data) return;
    setWallet(data);
    setView(VIEW.REDEEMED);
  }

  async function advanceRedemption() {
    const burns = wallet.chainMode === "sepolia";
    const copy = {
      locked: ["Conferindo seu pedido", "Estamos verificando a quantidade, o valor e o destino do resgate."],
      verified: burns ? ["Queimando suas cotas", "A rede de teste está registrando a queima. Isso pode levar até 1 minuto; você não precisa pedir de novo."] : ["Liberando o Pix simulado", "Estamos creditando o Pix simulado do resgate."],
      burning: ["Queimando suas cotas", "A rede de teste está registrando a queima. Isso pode levar até 1 minuto; você não precisa pedir de novo."],
      pix_credited: ["Finalizando suas cotas", "Estamos registrando o resgate e atualizando seu saldo."],
    }[redemption?.state] ?? ["Aguarde", "Estamos atualizando o resgate."];
    const data = await withLoading(copy, VIEW.REDEEMED, () => send({ action: "continueRedemption", redemptionId }));
    if (data) { setWallet(data); setView(VIEW.REDEEMED); }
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
    const data = await withLoading(["Transferindo suas cotas", "A rede de teste está registrando a transferência. Isso pode levar até 1 minuto."], VIEW.TRANSFER,
      () => send({ action: "transfer", transferId, quantity: transferQuantity, toIdentity }));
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

  function unlock() {
    localStorage.removeItem(LOCKED_KEY);
    setLocked(false);
  }

  /** "Sair" locks the wallet on this device; the welcome screen then offers to continue or to start another. */
  function lock() {
    localStorage.setItem(LOCKED_KEY, "1");
    setLocked(true);
    setWalletName("");
    setOrderId(null);
    setRedemptionId(null);
    welcomePlayedRef.current = false;
    setView(VIEW.WELCOME);
  }

  /** Opens the saved wallet right away, then refreshes it; a session that has expired falls back to a fresh welcome. */
  function continueSavedWallet() {
    unlock();
    setView(VIEW.WALLET);
    fetchWallet(profileId).then(data => {
      if (data?.signedIn) setWallet(data);
      else {
        setWallet(INITIAL_WALLET);
        setView(VIEW.WELCOME);
      }
    });
  }

  function playVoiceAnswer(audioId, { keepNotice = false, silent = false } = {}) {
    const answer = voiceCatalog.find(item => item.id === audioId) || voiceCatalog.find(item => item.id === "fallback");
    if (!answer || cancelVoiceRef.current) return;
    const audio = new Audio(`/voice/${answer.id}.mp3`);
    window.clearTimeout(voiceNoticeTimerRef.current);
    voiceAudioRef.current = audio;
    setVoiceState("speaking");
    const cue = VOICE_CUES[answer.id];
    setVoiceHighlightAction(cue ? null : VOICE_ACTIONS[answer.id] || null);
    if (cue) {
      const follow = () => {
        if (voiceAudioRef.current !== audio) return;
        const now = audio.currentTime;
        setVoiceHighlightAction(cue.find(part => now >= part.from && now < part.to)?.action || null);
        window.requestAnimationFrame(follow);
      };
      window.requestAnimationFrame(follow);
    }
    if (!keepNotice) setVoiceNotice("");
    audio.onended = () => {
      voiceAudioRef.current = null;
      setVoiceState("idle");
      setVoiceHighlightAction(null);
    };
    let failureHandled = false;
    const playbackFailed = () => {
      if (failureHandled) return;
      failureHandled = true;
      voiceAudioRef.current = null;
      setVoiceState("idle");
      setVoiceHighlightAction(null);
      if (silent) return;
      if (answer.id === "voice_unavailable") setVoiceNotice("Áudio indisponível agora. Use os botões da tela.");
      else {
        setVoiceNotice("Não consegui reproduzir a resposta. Tente novamente.");
        playVoiceAnswer("voice_unavailable", { keepNotice: true });
      }
    };
    audio.onerror = playbackFailed;
    audio.play().catch(playbackFailed);
  }

  async function sendVoiceQuestion(blob, durationSeconds, screen, context) {
    if (cancelVoiceRef.current) return;
    setVoiceState("processing");
    setVoiceNotice("Entendendo sua pergunta…");
    const form = new FormData();
    const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    form.append("audio", blob, `pergunta.${extension}`);
    form.append("screen", screen);
    form.append("context", context);
    form.append("durationSeconds", String(durationSeconds));
    try {
      const response = await fetch("/api/voice", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "A ajuda por voz está indisponível agora.");
      if (cancelVoiceRef.current) return;
      if (voiceContextRef.current?.screen === screen && voiceContextRef.current?.context === context) playVoiceAnswer(result.audioId);
      else {
        setVoiceState("idle");
        setVoiceNotice("");
      }
    } catch (error) {
      if (cancelVoiceRef.current) return;
      if (voiceContextRef.current?.screen !== screen || voiceContextRef.current?.context !== context) {
        setVoiceState("idle");
        setVoiceNotice("");
        return;
      }
      setVoiceState("idle");
      setVoiceNotice(error.message || "A ajuda por voz está indisponível agora. Tente novamente.");
      playVoiceAnswer("voice_unavailable", { keepNotice: true });
    }
  }

  async function startVoiceQuestion() {
    cancelVoiceRef.current = false;
    if (voiceState === "speaking") {
      voiceAudioRef.current?.pause();
      voiceAudioRef.current = null;
      setVoiceState("idle");
      setVoiceHighlightAction(null);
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

    const { screen, context } = voiceContextRef.current || {};
    if (!screen || !context) {
      playVoiceAnswer("voice_unavailable");
      return;
    }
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
        void sendVoiceQuestion(blob, duration, screen, context);
      };
      recorder.start(200);
      voiceStartedAtRef.current = performance.now();
      setVoiceState("listening");
      setVoiceNotice("Ouvindo…");
      voiceTimerRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 8000);
    } catch {
      setVoiceState("idle");
      setVoiceNotice("Microfone não disponível. Use os botões da tela.");
      playVoiceAnswer("voice_unavailable", { keepNotice: true });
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
    [VIEW.ACTION_LOADING]: loadingOperation?.[0] || "Aguarde",
  }[view];
  const backTarget = BACK_TARGETS[view];
  const voice = !WELCOME_VIEWS.includes(view) && view !== VIEW.LOADING && <VoiceButton state={voiceState} onClick={startVoiceQuestion} />;

  return (
    <PhonePreview profileId={profileId} ownerName={ownerName} active={active} view={view} isWelcome={isWelcome} onBack={backTarget && !busy ? goTo(backTarget) : null} voiceHighlightAction={voiceHighlightAction}>
      {screenTitle && <header className="screen-label">
        <span className="screen-title">{screenTitle}</span>
        {!WELCOME_VIEWS.includes(view) && view !== VIEW.LOADING && view !== VIEW.ACTION_LOADING && <div className="heading-actions">
          {voice}
          <Button variant="icon-button sign-out" aria-label="Sair da conta" title="Sair" disabled={busy} onClick={lock}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>
          </Button>
        </div>}
      </header>}
      {voiceNotice && <div className="voice-notice" role="status" aria-live="polite" aria-atomic="true">{voiceNotice}</div>}
      {error && <p role="alert" className="screen-alert">{error}</p>}
      {view === VIEW.LOADING && busy && <WalletLoading profileId={profileId} />}
      {view === VIEW.ACTION_LOADING && loadingOperation && <ActionLoading title={loadingOperation[0]} detail={loadingOperation[1]} />}
      {isWelcome && view === VIEW.WELCOME && <Welcome busy={busy} savedName={savedName} onCreate={() => setView(VIEW.CREATE)} onContinue={continueSavedWallet} />}
      {view === VIEW.CREATE && <CreateWallet busy={busy} error={error} name={walletName} replacingName={savedName} onNameChange={setWalletName} onBack={goTo(VIEW.WELCOME)} onCreate={createWallet} />}
      {view === VIEW.WALLET && (
        <Wallet wallet={wallet} busy={busy} onInvest={startPurchase} onOpenOrder={openOrder} onReviewRedeem={reviewRedeem} onReviewTransfer={reviewTransfer}
          onOpenRedemption={openRedemption} onStartRecovery={startRecovery}
          onApproveRecovery={() => recoveryAction("approveRecovery")} onCancelRecovery={() => recoveryAction("cancelRecovery")}
          onCompleteRecovery={() => recoveryAction("completeRecovery")} onSignOut={lock} voice={null} />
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
      {view === VIEW.TRANSFERRED && <Transferred quantity={transferQuantity} receiver={transferReceiver} chainMode={wallet.chainMode} txHash={wallet.transfers?.find(item => item.id === transferId)?.chainTxHash} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
    </PhonePreview>
  );
}

export default function Lina() {
  const [ownerName, setOwnerName] = useState("");
  return <div className="preview">
    <div className="phone-stage">
      <section id="phone-luiza" aria-label="Aparelho" className="phone-unit phone-active">
        <LinaPhone profileId="luiza" active ownerName={ownerName} onOwnerName={setOwnerName} />
      </section>
    </div>
    <a className="android-download" href="https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk">
      <span className="android-download-icon" aria-hidden="true">↓</span>
      <span className="android-download-copy"><strong>App para Android</strong><small>Baixar APK mais recente</small></span>
    </a>
  </div>;
}
