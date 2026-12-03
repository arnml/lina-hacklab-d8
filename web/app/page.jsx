"use client";

import { useEffect, useState } from "react";
import { MIN_QUANTITY, ORDER_STATE } from "../lib/orders.mjs";
import { PhonePreview } from "./phone-preview";
import { fetchWallet, INITIAL_WALLET, useDemoApi } from "./use-demo-api";
import { Button, IdentitySheet, Offer, Pix, Processing, Receipt, Redeem, RedemptionProgress, Transfer, Transferred, Wallet, WalletLoading, Welcome } from "./screens";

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
const GUIDE_TIPS = {
  [VIEW.IDENTITY]: "Perfil de teste. Nenhuma senha ou passkey real.",
  [VIEW.WALLET]: "A compra entra no saldo após o registro.",
  [VIEW.OFFER]: "Escolha a quantidade e gere um Pix de teste.",
  [VIEW.PIX]: "Confirme o Pix de teste para liberar o registro.",
  [VIEW.PROCESSING]: "Consulte o mesmo pedido para iniciar ou retomar o registro.",
  [VIEW.RECEIPT]: "Confira o recibo e o registro da compra.",
  [VIEW.REDEEM]: "Revise quantidade, estimativa e destino antes de confirmar.",
  [VIEW.REDEEMED]: "Avance as etapas do resgate simulado.",
  [VIEW.TRANSFER]: "Revise o destino. O limite diário é de cinco cotas.",
};

function LinaPhone({ profileId, active }) {
  const [view, setView] = useState(VIEW.LOADING);
  const [wallet, setWallet] = useState(INITIAL_WALLET);
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [redeemQuantity, setRedeemQuantity] = useState(1);
  const [redemptionId, setRedemptionId] = useState(null);
  const [transferId, setTransferId] = useState(null);
  const [transferQuantity, setTransferQuantity] = useState(1);
  const [guideEnabled, setGuideEnabled] = useState(true);
  const [guideDismissed, setGuideDismissed] = useState(false);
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
    try { setGuideEnabled(localStorage.getItem("lina-guide") !== "off"); } catch { /* storage may be unavailable */ }
  }, []);

  useEffect(() => setGuideDismissed(false), [view]);

  function toggleGuide(enabled) {
    setGuideEnabled(enabled);
    try { localStorage.setItem("lina-guide", enabled ? "on" : "off"); } catch { /* storage may be unavailable */ }
  }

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
    setView(VIEW.WELCOME);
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

  const dialog = view === VIEW.IDENTITY && (
    <IdentitySheet busy={busy} error={error} identityName={profileId === "luiza" ? "Luiza Moya" : "Pessoa de confiança"}
      onCancel={goTo(VIEW.WELCOME)} onConfirm={() => act("signIn", VIEW.WALLET)} />
  );

  const guideText = view === VIEW.TRANSFERRED
    ? `A carteira de ${wallet.profile?.id === "luiza" ? "pessoa de confiança" : "Luiza"} foi atualizada.`
      : view === VIEW.WALLET && wallet.chainMode === "sepolia"
      ? profileId === "luiza" ? "Compra na Sepolia; resgates e transferências são simulados." : "Resgates e transferências são simulados."
      : view === VIEW.WALLET && wallet.chainMode === "invalid"
        ? "Rede indisponível. Ações pausadas."
        : view === VIEW.WALLET
          ? "Saldo após o registro. Resgates e transferências têm limite diário."
          : GUIDE_TIPS[view] || "Use as duas contas para explorar a demonstração da Lina.";
  const guide = view !== VIEW.LOADING && !WELCOME_VIEWS.includes(view) && <section className={`guide-card${guideEnabled && !guideDismissed ? " active" : ""}`}>
    {guideEnabled && !guideDismissed
      ? <><p>{guideText}</p><div>
          <button type="button" className="guide-dismiss" onClick={() => setGuideDismissed(true)}>Entendi</button>
          <button type="button" className="guide-disable" onClick={() => toggleGuide(false)}>Desligar dicas</button>
        </div></>
      : <button type="button" className="guide-enable" onClick={() => toggleGuide(true)}>Mostrar dica</button>}
  </section>;

  return (
    <PhonePreview profileId={profileId} active={active} view={view} isWelcome={isWelcome} dialog={dialog || null} guide={guide}>
      {screenTitle && <header className={`screen-label${backTarget ? " has-back" : ""}`}>
        {backTarget && <Button variant="back" aria-label="Voltar" onClick={goTo(backTarget)}>‹</Button>}
        <span>{screenTitle}</span>
      </header>}
      {error && !dialog && <p role="alert" className="screen-alert">{error}</p>}
      {view === VIEW.LOADING && busy && <WalletLoading profileId={profileId} />}
      {isWelcome && view === VIEW.WELCOME && <Welcome busy={busy} profileId={profileId} onContinue={() => setView(VIEW.IDENTITY)} />}
      {view === VIEW.WALLET && (
        <Wallet wallet={wallet} busy={busy} onInvest={startPurchase} onOpenOrder={openOrder} onReviewRedeem={reviewRedeem} onReviewTransfer={reviewTransfer}
          onOpenRedemption={openRedemption} onStartRecovery={startRecovery}
          onApproveRecovery={() => recoveryAction("approveRecovery")} onCancelRecovery={() => recoveryAction("cancelRecovery")}
          onCompleteRecovery={() => recoveryAction("completeRecovery")} onSignOut={signOut} />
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
