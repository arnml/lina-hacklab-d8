"use client";

import { useEffect, useRef, useState } from "react";
import { MIN_QUANTITY, ORDER_STATE } from "../lib/orders.mjs";
import voiceCatalog from "../lib/voice-catalog.json" with { type: "json" };
import { purchaseValue, redemptionValue, sharesLabel } from "./format";
import { BankApp, bankBalance, BiometricSheet } from "./motion-parts";
import { PhonePreview } from "./phone-preview";
import { JuryChat } from "./jury-chat";
import { enterDemoProfile, fetchAction, fetchWallet, INITIAL_WALLET, useDemoApi } from "./use-demo-api";
import { AuditTimeline, CustodyVerificationStep, DificilWalletPanel, RecoveryFlow, SponsoredFeeCard } from "./dificil-screens";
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
  BANK_PAY: "bank-pay",
  BANK_PAYOUT: "bank-payout",
  RECOVERY: "recovery",
  AUDIT: "audit",
};
const BANK_VIEWS = [VIEW.BANK_PAY, VIEW.BANK_PAYOUT];
const PROFILE_KEY = "lina:profile";

/** Big caption beside the phone on desktop: where the person is in the journey. */
function captionFor(view, redemption) {
  return ({
    [VIEW.WELCOME]: { eyebrow: "Lina · demonstração", text: "Do Pix à cota em 60 segundos." },
    [VIEW.CREATE]: { eyebrow: "Sua carteira", text: "Sem senha. Sem frase secreta." },
    [VIEW.WALLET]: { eyebrow: "Carteira", text: "Tudo o que é seu, num só lugar." },
    [VIEW.OFFER]: { eyebrow: "Passo 1", text: "Escolha suas cotas." },
    [VIEW.PIX]: { eyebrow: "Passo 2", text: "Pague com Pix, como sempre." },
    [VIEW.BANK_PAY]: { eyebrow: "Passo 2 · no banco", text: "Confirme o Pix no app do banco." },
    [VIEW.PROCESSING]: { eyebrow: "Passo 3", text: "Pix recebido. Agora, o registro." },
    [VIEW.RECEIPT]: { eyebrow: "Pronto", text: "Cotas registradas. Recibo na mão." },
    [VIEW.REDEEM]: { eyebrow: "Resgate", text: "Confira tudo antes de autorizar." },
    [VIEW.REDEEMED]: { eyebrow: "Resgate", text: redemption?.state === "finalized" ? "Resgate concluído." : "Cada etapa, à vista." },
    [VIEW.BANK_PAYOUT]: { eyebrow: "No banco", text: "O Pix do resgate chegou." },
    [VIEW.TRANSFER]: { eyebrow: "Transferência", text: "Para quem você confia." },
    [VIEW.TRANSFERRED]: { eyebrow: "Transferência", text: "Cotas entregues." },
  })[view] || null;
}

/** Short status read by screen readers when the screen changes. */
function announceFor(view, redemption) {
  return ({
    [VIEW.WALLET]: "Carteira aberta.",
    [VIEW.OFFER]: "Escolha a quantidade de cotas.",
    [VIEW.PIX]: "Pix aguardando pagamento.",
    [VIEW.BANK_PAY]: "App do banco fictício aberto. Confira o Pix para a Lina.",
    [VIEW.PROCESSING]: "Pix recebido. Registro das cotas pendente.",
    [VIEW.RECEIPT]: "Cotas registradas. Recibo da compra.",
    [VIEW.REDEEM]: "Revise o resgate.",
    [VIEW.REDEEMED]: `Resgate: ${redemption?.state === "finalized" ? "concluído" : "em andamento"}.`,
    [VIEW.BANK_PAYOUT]: "App do banco fictício aberto. Pix do resgate recebido.",
  })[view] || "";
}

/** Screen that best represents an order in each state. */
const VIEW_BY_ORDER_STATE = {
  [ORDER_STATE.WAITING_PIX]: VIEW.PIX,
  [ORDER_STATE.PIX_RECEIVED]: VIEW.PROCESSING,
  [ORDER_STATE.REGISTERED]: VIEW.RECEIPT,
};

const WELCOME_VIEWS = [VIEW.WELCOME, VIEW.CREATE];
const BACK_TARGETS = { [VIEW.RECOVERY]: VIEW.WALLET, [VIEW.AUDIT]: VIEW.WALLET, [VIEW.PIX]: VIEW.WALLET, [VIEW.OFFER]: VIEW.WALLET, [VIEW.REDEEM]: VIEW.WALLET, [VIEW.TRANSFER]: VIEW.WALLET };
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

function LinaPhone({ profileId, active, ownerName, onOwnerName, onProfileChange }) {
  const [view, setView] = useState(VIEW.LOADING);
  const pendingRecoveryViewRef = useRef(false);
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
  const [biometric, setBiometric] = useState(null);
  const [bioSummary, setBioSummary] = useState(null);
  const [bankBefore, setBankBefore] = useState(undefined);
  const [entering, setEntering] = useState(false);
  const [entryError, setEntryError] = useState("");
  // Nível Difícil (registro público v2): conta, taxa de rede, recuperação, trilha e custódia.
  const [dificil, setDificil] = useState(null);
  const [audit, setAudit] = useState(null);
  const [custody, setCustody] = useState(null);
  const [recoveryFlash, setRecoveryFlash] = useState(null);
  const { busy: apiBusy, error, send } = useDemoApi(profileId, { onBiometric: setBiometric });
  const busy = apiBusy || entering;
  const demo = Boolean(wallet.demoProfile);

  /** Sends a signed operation. Demo profiles show `summary` on the simulated fingerprint sheet while the server signs. */
  function sendSigned(body, summary) {
    setBioSummary(summary);
    return send(body, { demo });
  }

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
      const toRecovery = pendingRecoveryViewRef.current && data?.signedIn;
      pendingRecoveryViewRef.current = false;
      setView(toRecovery ? VIEW.RECOVERY : data?.signedIn && !isLocked ? VIEW.WALLET : VIEW.WELCOME);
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

  const v2 = wallet.chainVersion === "v2";
  const refreshDificil = () => (v2 ? fetchAction({ action: "dificilStatus" }, profileId).then(data => data && setDificil(data)) : Promise.resolve());
  useEffect(() => {
    if (v2 && [VIEW.WALLET, VIEW.RECOVERY, VIEW.RECEIPT, VIEW.TRANSFERRED, VIEW.REDEEMED].includes(view)) refreshDificil();
  }, [v2, view, profileId, wallet]);
  // While a recovery waits for approval or for the security window, keep its state fresh (another profile acts).
  useEffect(() => {
    if (!v2 || view !== VIEW.RECOVERY) return undefined;
    const timer = setInterval(refreshDificil, 5000);
    return () => clearInterval(timer);
  }, [v2, view, profileId]);
  useEffect(() => {
    if (view === VIEW.AUDIT) fetchAction({ action: "auditTrail" }, profileId).then(setAudit);
  }, [view, profileId]);
  useEffect(() => {
    const paid = redemption && ["pix_credited", "finalized"].includes(redemption.state);
    if (v2 && view === VIEW.REDEEMED && paid) fetchAction({ action: "custodyStatus", redemptionId: redemption.id }, profileId).then(setCustody);
    else setCustody(null);
  }, [v2, view, redemption?.id, redemption?.state, profileId]);

  /** Recovery actions; each answer carries the updated recovery. */
  async function recoveryStep(body) {
    const data = await send(body, { demo });
    if (!data) return;
    if (data.recovery && ["completed", "cancelled"].includes(data.recovery.state)) setRecoveryFlash({ ...data.recovery, justFinished: true });
    await refreshDificil();
    const fresh = await fetchWallet(profileId);
    if (fresh) setWallet(fresh);
  }

  /** The trusted person and Luiza share this demo session: switch the phone to the other profile, staying on the recovery. */
  async function switchRecoveryProfile(identity) {
    const data = await fetchAction({ action: "switchProfile" }, identity);
    if (!data?.signedIn) return;
    localStorage.setItem(PROFILE_KEY, identity);
    welcomePlayedRef.current = true;
    setDificil(null);
    onProfileChange?.(identity);
    pendingRecoveryViewRef.current = true;
  }

  /** Runs an order action on the server and, on success, shows `nextView`. */
  async function act(action, nextView, extra = {}) {
    const operation = {
      create: ["Gerando seu Pix", "Estamos preparando o código Pix do seu pedido."],
      pay: ["Confirmando seu Pix", "Estamos atualizando o pagamento do pedido."],
      register: ["Consultando o registro", "O registro público está confirmando suas cotas. Isso pode levar até 1 minuto; você não precisa pagar de novo."],
    }[action];
    if (operation) {
      setLoadingOperation(operation);
      setView(VIEW.ACTION_LOADING);
    }
    const body = { action, orderId, ...extra };
    const data = action === "create"
      ? await sendSigned(body, [["Operação", "Compra de cotas"], ["Quantidade", sharesLabel(extra.quantity)], ["Valor", purchaseValue(extra.quantity)], ["Pagamento", "Pix"]])
      : await send(body);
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

  /** The Pix is confirmed inside the fictional bank app; it calls the same simulated Pix confirmation as before. */
  async function payInBank() {
    const data = await send({ action: "pay", orderId });
    if (!data) return;
    setWallet(data);
    setView(VIEW.PROCESSING);
  }

  function openBank(target) {
    setBankBefore(target === VIEW.BANK_PAYOUT ? bankBalance({ ...wallet, redemptions: wallet.redemptions.filter(item => item.id !== redemptionId) }) : undefined);
    setView(target);
  }

  /** Opens a ready-made demo profile. A created wallet on this device is left for a fresh demo session. */
  async function enterDemo(identity) {
    setEntering(true);
    setEntryError("");
    try {
      const data = await enterDemoProfile(identity, { fresh: Boolean(wallet.signedIn && !wallet.demoProfile) });
      localStorage.setItem(PROFILE_KEY, identity);
      unlock();
      welcomePlayedRef.current = false;
      setOrderId(null);
      setRedemptionId(null);
      setWallet(data);
      onProfileChange?.(identity);
      setView(VIEW.WALLET);
    } catch (failure) {
      setEntryError(failure?.message || "Não foi possível abrir a demonstração. Tente de novo.");
    } finally {
      setEntering(false);
    }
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
      () => sendSigned({ action: "redeem", redemptionId, quantity: redeemQuantity },
        [["Operação", "Resgate de cotas"], ["Quantidade", sharesLabel(redeemQuantity)], ["Valor estimado", redemptionValue(redeemQuantity)], ["Destino do Pix", wallet.profile?.pixDestination ?? "Conta demonstrativa"]]));
    if (!data) return;
    setWallet(data);
    setView(VIEW.REDEEMED);
  }

  async function advanceRedemption() {
    const burns = wallet.chainMode === "sepolia";
    const writeOff = ["Dando baixa nas cotas", "O registro público está anotando a baixa das cotas. Isso pode levar até 1 minuto; você não precisa pedir de novo."];
    const copy = {
      locked: ["Conferindo seu pedido", "Estamos verificando a quantidade, o valor e o destino do resgate."],
      verified: burns ? writeOff : ["Liberando o Pix simulado", "Estamos creditando o Pix simulado do resgate."],
      burning: writeOff,
      pix_credited: ["Finalizando suas cotas", "Estamos registrando o resgate e atualizando seu saldo."],
    }[redemption?.state] ?? ["Aguarde", "Estamos atualizando o resgate."];
    const before = redemption?.state;
    const balanceBefore = bankBalance(wallet);
    const data = await withLoading(copy, VIEW.REDEEMED, () => send({ action: "continueRedemption", redemptionId }));
    if (!data) return;
    setWallet(data);
    const after = data.redemptions?.find(item => item.id === redemptionId)?.state;
    // The payout Pix just arrived: turn the phone to the bank app to show it landing.
    if (before !== "pix_credited" && after === "pix_credited") {
      setBankBefore(balanceBefore);
      setView(VIEW.BANK_PAYOUT);
    } else setView(VIEW.REDEEMED);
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
    const data = await withLoading(["Transferindo suas cotas", "O registro público está anotando a transferência. Isso pode levar até 1 minuto."], VIEW.TRANSFER,
      () => sendSigned({ action: "transfer", transferId, quantity: transferQuantity, toIdentity },
        [["Operação", "Transferência de cotas"], ["Quantidade", sharesLabel(transferQuantity)], ["Valor estimado", redemptionValue(transferQuantity)], ["Destino", transferReceiver]]));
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
    [VIEW.RECOVERY]: "Recuperar acesso",
    [VIEW.AUDIT]: "Atividade conferível",
    [VIEW.ACTION_LOADING]: loadingOperation?.[0] || "Aguarde",
  }[view];
  const backTarget = BACK_TARGETS[view];
  const inBank = BANK_VIEWS.includes(view);
  const voice = !WELCOME_VIEWS.includes(view) && view !== VIEW.LOADING && <VoiceButton state={voiceState} onClick={startVoiceQuestion} />;
  const payerName = wallet.profile?.id === "guardian" ? "Pessoa de confiança" : (wallet.profile?.displayName ?? "Luiza Moya");
  const redemptionAmount = redemption ? (redemption.valueBrl ?? 0) / 100 : 0;

  return (
    <PhonePreview profileId={profileId} ownerName={ownerName} active={active} view={view} context={inBank ? "bank" : "lina"} isWelcome={isWelcome}
      onBack={backTarget && !busy ? goTo(backTarget) : null} voiceHighlightAction={voiceHighlightAction}
      caption={captionFor(view, redemption)} announce={announceFor(view, redemption)}
      overlay={<BiometricSheet state={biometric} summary={bioSummary} />}>
      {screenTitle && !inBank && <header className="screen-label">
        <span className="screen-title">{screenTitle}</span>
        {!WELCOME_VIEWS.includes(view) && view !== VIEW.LOADING && view !== VIEW.ACTION_LOADING && <div className="heading-actions">
          {voice}
          <Button variant="icon-button sign-out" aria-label="Sair da conta" title="Sair" disabled={busy} onClick={lock}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>
          </Button>
        </div>}
      </header>}
      {voiceNotice && !inBank && <div className="voice-notice" role="status" aria-live="polite" aria-atomic="true">{voiceNotice}</div>}
      {error && !inBank && view !== VIEW.CREATE && <p role="alert" className="screen-alert">{error}</p>}
      {view === VIEW.LOADING && busy && <WalletLoading profileId={profileId} />}
      {view === VIEW.ACTION_LOADING && loadingOperation && <ActionLoading title={loadingOperation[0]} detail={loadingOperation[1]} />}
      {isWelcome && view === VIEW.WELCOME && <Welcome busy={busy} savedName={savedName} error={entryError} onDemo={enterDemo} onCreate={() => setView(VIEW.CREATE)} onContinue={continueSavedWallet} />}
      {view === VIEW.CREATE && <CreateWallet busy={busy} error={error} name={walletName} replacingName={savedName} onNameChange={setWalletName} onBack={goTo(VIEW.WELCOME)} onCreate={createWallet} onDemo={() => enterDemo("luiza")} />}
      {view === VIEW.WALLET && (
        <Wallet wallet={wallet} busy={busy} onInvest={startPurchase} onOpenOrder={openOrder} onReviewRedeem={reviewRedeem} onReviewTransfer={reviewTransfer}
          onOpenRedemption={openRedemption} onStartRecovery={startRecovery}
          onApproveRecovery={() => recoveryAction("approveRecovery")} onCancelRecovery={() => recoveryAction("cancelRecovery")}
          onCompleteRecovery={() => recoveryAction("completeRecovery")} onSignOut={lock} voice={null} />
      )}
      {view === VIEW.WALLET && v2 && <DificilWalletPanel status={dificil} profileId={profileId} busy={busy}
        onOpenRecovery={() => { setRecoveryFlash(null); setView(VIEW.RECOVERY); }} onOpenAudit={goTo(VIEW.AUDIT)} />}
      {view === VIEW.RECOVERY && <RecoveryFlow recovery={recoveryFlash ?? dificil?.recovery} profileId={profileId} balance={wallet.balance} accountAddress={dificil?.account?.address}
        busy={busy} error={error}
        onBegin={({ deviceLabel }) => recoveryStep({ action: "recoveryBegin", deviceLabel })}
        onApprove={() => recoveryStep({ action: "recoveryApprove", recoveryId: dificil?.recovery?.id })}
        onCancel={() => recoveryStep({ action: "recoveryCancel", recoveryId: dificil?.recovery?.id })}
        onFinalize={() => recoveryStep({ action: "recoveryFinalize", recoveryId: dificil?.recovery?.id })}
        onSwitchProfile={switchRecoveryProfile} onDone={() => { setRecoveryFlash(null); setView(VIEW.WALLET); }} />}
      {view === VIEW.AUDIT && <AuditTimeline events={audit?.events ?? []} integrity={audit?.integrity} />}
      {view === VIEW.OFFER && (
        <Offer quantity={quantity} chainMode={wallet.chainMode} busy={busy} demo={demo} onQuantityChange={setQuantity} onCreateOrder={() => act("create", VIEW.PIX, { quantity })} />
      )}
      {view === VIEW.PIX && order && (
        <Pix order={order} orderCode={orderCode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} onOpenBank={() => openBank(VIEW.BANK_PAY)} />
      )}
      {view === VIEW.BANK_PAY && order && (
        <BankApp mode="pay" amount={order.quantity * 50} orderCode={orderCode} balance={bankBalance(wallet)} payer={payerName} busy={busy} error={error}
          onConfirm={payInBank} onBack={goTo(VIEW.PIX)} />
      )}
      {view === VIEW.PROCESSING && order && (
        <Processing order={order} chainMode={wallet.chainMode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} onCheckRegistration={() => act("register", VIEW.RECEIPT)} />
      )}
      {view === VIEW.RECEIPT && order && <Receipt order={order} orderCode={orderCode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
      {view === VIEW.RECEIPT && order && v2 && <SponsoredFeeCard ledger={dificil?.sponsorship} />}
      {view === VIEW.REDEEM && (
        <Redeem balance={wallet.balance} quantity={redeemQuantity} dailyLimit={wallet.dailyLimit} pixDestination={wallet.profile?.pixDestination ?? "Conta demonstrativa"} chainMode={wallet.chainMode}
          busy={busy} demo={demo} onQuantityChange={changeRedeemQuantity} onAuthorize={authorizeRedeem} />
      )}
      {view === VIEW.REDEEMED && redemption && <RedemptionProgress redemption={redemption} chainMode={wallet.chainMode} busy={busy} onAdvance={advanceRedemption} onCancel={cancelCurrentRedemption} onViewWallet={goTo(VIEW.WALLET)} onOpenBank={() => openBank(VIEW.BANK_PAYOUT)} />}
      {view === VIEW.REDEEMED && redemption && v2 && custody && <CustodyVerificationStep custody={custody} />}
      {view === VIEW.REDEEMED && redemption && v2 && custody?.released && <SponsoredFeeCard ledger={dificil?.sponsorship} />}
      {view === VIEW.BANK_PAYOUT && redemption && (
        <BankApp mode="payout" amount={redemptionAmount} balance={bankBalance(wallet)} balanceBefore={bankBefore} payer={payerName} onBack={goTo(VIEW.REDEEMED)} />
      )}
      {view === VIEW.TRANSFER && <Transfer balance={wallet.balance} quantity={transferQuantity} receiver={transferReceiver} dailyLimit={wallet.dailyLimit} chainMode={wallet.chainMode} busy={busy} demo={demo}
        onQuantityChange={setTransferQuantity} onAuthorize={authorizeTransfer} />}
      {view === VIEW.TRANSFERRED && <Transferred quantity={transferQuantity} receiver={transferReceiver} chainMode={wallet.chainMode} txHash={wallet.transfers?.find(item => item.id === transferId)?.chainTxHash} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
      {view === VIEW.TRANSFERRED && v2 && <SponsoredFeeCard ledger={dificil?.sponsorship} />}
    </PhonePreview>
  );
}

export default function Lina() {
  const [ownerName, setOwnerName] = useState("");
  const [profileId, setProfileId] = useState("luiza");
  useEffect(() => {
    const saved = localStorage.getItem(PROFILE_KEY);
    if (saved === "guardian") setProfileId(saved);
  }, []);
  return <div className="preview">
    <div className="phone-stage">
      <section id="phone-luiza" aria-label="Aparelho" className="phone-unit phone-active">
        <LinaPhone profileId={profileId} active ownerName={ownerName} onOwnerName={setOwnerName} onProfileChange={setProfileId} />
      </section>
    </div>
    <JuryChat />
    <a className="android-download" href="https://github.com/arnml/lina-hacklab-d8/releases/latest/download/Lina.apk">
      <span className="android-download-icon" aria-hidden="true">↓</span>
      <span className="android-download-copy"><strong>App para Android</strong><small>Baixar APK mais recente</small></span>
    </a>
  </div>;
}
