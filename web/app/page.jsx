"use client";

import { useEffect, useState } from "react";
import { MIN_QUANTITY, ORDER_STATE } from "../lib/orders.mjs";
import { PhonePreview } from "./phone-preview";
import { fetchWallet, INITIAL_WALLET, useDemoApi } from "./use-demo-api";
import { Button, IdentitySheet, Offer, Pix, Processing, Receipt, Redeem, RedemptionProgress, Transfer, Transferred, Wallet, Welcome } from "./screens";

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
  [VIEW.IDENTITY]: "Esta conta é de demonstração. A confirmação não cria uma passkey real.",
  [VIEW.WALLET]: "O saldo só muda depois que a compra é registrada.",
  [VIEW.OFFER]: "Escolha as cotas e gere um Pix fictício. Nenhuma cota entra no saldo antes do registro.",
  [VIEW.PIX]: "O pagamento é simulado. Sem confirmar o Pix, o pedido continua aguardando.",
  [VIEW.PROCESSING]: "Se a rede demorar, consulte o mesmo pedido. Não gere outro Pix.",
  [VIEW.RECEIPT]: "Este recibo mostra as cotas registradas e, no modo Sepolia, o link da transação.",
  [VIEW.REDEEM]: "Confira a quantidade, o valor estimado, o destino Pix e o limite restante.",
  [VIEW.REDEEMED]: "Acompanhe as etapas do mesmo pedido. O pagamento desta demonstração não é real.",
  [VIEW.TRANSFER]: "A transferência é imediata na simulação e consome o limite diário de saídas.",
};

export default function Lina() {
  const [view, setView] = useState(VIEW.LOADING);
  const [wallet, setWallet] = useState(INITIAL_WALLET);
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [redeemQuantity, setRedeemQuantity] = useState(1);
  const [redemptionId, setRedemptionId] = useState(null);
  const [transferId, setTransferId] = useState(null);
  const [transferQuantity, setTransferQuantity] = useState(1);
  const [welcomeProfile, setWelcomeProfile] = useState("luiza");
  const [guideEnabled, setGuideEnabled] = useState(true);
  const [guideDismissed, setGuideDismissed] = useState(false);
  const { busy, error, send } = useDemoApi();

  const order = wallet.orders.find(item => item.id === orderId);
  const redemption = wallet.redemptions.find(item => item.id === redemptionId);
  const transferReceiver = wallet.profile?.id === "guardian" ? "Luiza Moya" : "Pessoa de confiança";
  const orderCode = order?.id.slice(0, 8).toUpperCase();
  const isWelcome = WELCOME_VIEWS.includes(view);
  const goTo = target => () => setView(target);

  useEffect(() => {
    fetchWallet().then(data => {
      if (data) setWallet(data);
      setView(data?.signedIn ? VIEW.WALLET : VIEW.WELCOME);
    });
  }, []);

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
    const data = await send({ action, orderId, ...extra });
    if (!data) return;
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

  async function switchProfile(profileId) {
    const data = await send({ action: "switchProfile", profileId });
    if (!data) return;
    setWallet(data);
    setOrderId(null);
    setRedemptionId(null);
    setView(VIEW.WALLET);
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
    <IdentitySheet busy={busy} error={error} identityName={welcomeProfile === "luiza" ? "Luiza Moya" : "Pessoa de confiança"}
      onCancel={goTo(VIEW.WELCOME)} onConfirm={() => act("signIn", VIEW.WALLET, { profileId: welcomeProfile })} />
  );

  const guideText = view === VIEW.TRANSFERRED
    ? `${wallet.profile?.id === "luiza" ? "A pessoa de confiança" : "Luiza Moya"} recebe as cotas sem precisar aceitar o envio.`
    : view === VIEW.WALLET && wallet.chainMode === "sepolia"
      ? "A compra da Luiza tem registro verificável na Sepolia. Resgates e transferências são simulados e mudam apenas o saldo disponível da demonstração."
      : view === VIEW.WALLET && wallet.chainMode === "invalid"
        ? "As ações estão indisponíveis enquanto a configuração da rede é corrigida."
        : view === VIEW.WALLET
          ? "O saldo só muda depois que a compra é registrada. Resgates e transferências usam o limite diário."
          : GUIDE_TIPS[view] || "Use as duas contas para explorar a demonstração da Lina.";
  const guide = view !== VIEW.LOADING && !WELCOME_VIEWS.includes(view) && <section className={`guide-card${guideEnabled && !guideDismissed ? " active" : ""}`}>
    {guideEnabled && !guideDismissed
      ? <><p>{guideText}</p><div>
          <button type="button" className="guide-dismiss" onClick={() => setGuideDismissed(true)}>Entendi</button>
          <button type="button" className="guide-disable" onClick={() => toggleGuide(false)}>Desligar guia</button>
        </div></>
      : <button type="button" className="guide-enable" onClick={() => toggleGuide(true)}>Dica · guia {guideEnabled ? "oculto nesta tela" : "desligado"} · ativar</button>}
  </section>;

  return (
    <PhonePreview view={view} isWelcome={isWelcome} dialog={dialog || null} guide={guide}>
      {screenTitle && <header className={`screen-label${backTarget ? " has-back" : ""}`}>
        {backTarget && <Button variant="back" aria-label="Voltar" onClick={goTo(backTarget)}>‹</Button>}
        <span>{screenTitle}</span>
      </header>}
      {error && !dialog && <p role="alert" className="screen-alert">{error}</p>}
      {view === VIEW.LOADING && <p>Carregando…</p>}
      {isWelcome && <Welcome busy={busy} onContinue={profileId => {
        setWelcomeProfile(profileId);
        setView(VIEW.IDENTITY);
      }} />}
      {view === VIEW.WALLET && (
        <Wallet wallet={wallet} busy={busy} onInvest={startPurchase} onOpenOrder={openOrder} onReviewRedeem={reviewRedeem} onReviewTransfer={reviewTransfer}
          onOpenRedemption={openRedemption} onSwitchProfile={switchProfile} onStartRecovery={startRecovery}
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
