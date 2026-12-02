"use client";

import { useEffect, useState } from "react";
import { ORDER_STATE } from "../lib/orders.mjs";
import { PhonePreview } from "./phone-preview";
import { fetchWallet, INITIAL_WALLET, useDemoApi } from "./use-demo-api";
import { Button, IdentitySheet, Offer, Pix, Processing, Receipt, Redeem, Redeemed, Wallet, Welcome } from "./screens";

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
};

/** Screen that best represents an order in each state. */
const VIEW_BY_ORDER_STATE = {
  [ORDER_STATE.WAITING_PIX]: VIEW.PIX,
  [ORDER_STATE.PIX_RECEIVED]: VIEW.PROCESSING,
  [ORDER_STATE.REGISTERED]: VIEW.RECEIPT,
};

const WELCOME_VIEWS = [VIEW.WELCOME, VIEW.IDENTITY];
const BACK_TARGETS = { [VIEW.PIX]: VIEW.OFFER, [VIEW.OFFER]: VIEW.WALLET, [VIEW.REDEEM]: VIEW.WALLET };

export default function Lina() {
  const [view, setView] = useState(VIEW.LOADING);
  const [wallet, setWallet] = useState(INITIAL_WALLET);
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [redeemQuantity, setRedeemQuantity] = useState(1);
  const [redemptionId, setRedemptionId] = useState(null);
  const { busy, error, send } = useDemoApi();

  const order = wallet.orders.find(item => item.id === orderId);
  const redemption = wallet.redemptions.find(item => item.id === redemptionId);
  const orderCode = order?.id.slice(0, 8).toUpperCase();
  const isWelcome = WELCOME_VIEWS.includes(view);
  const goTo = target => () => setView(target);

  useEffect(() => {
    fetchWallet().then(data => {
      if (data) setWallet(data);
      setView(data?.signedIn ? VIEW.WALLET : VIEW.WELCOME);
    });
  }, []);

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
    setRedeemQuantity(wallet.balance);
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
  }[view];
  const backTarget = BACK_TARGETS[view];

  const dialog = view === VIEW.IDENTITY && (
    <IdentitySheet busy={busy} error={error} onCancel={goTo(VIEW.WELCOME)} onConfirm={() => act("signIn", VIEW.WALLET)} />
  );

  return (
    <PhonePreview view={view} isWelcome={isWelcome} dialog={dialog || null}>
      {screenTitle && <header className={`screen-label${backTarget ? " has-back" : ""}`}>
        {backTarget && <Button variant="back" aria-label="Voltar" onClick={goTo(backTarget)}>‹</Button>}
        <span>{screenTitle}</span>
      </header>}
      {view === VIEW.LOADING && <p>Carregando…</p>}
      {isWelcome && <Welcome busy={busy} onContinue={goTo(VIEW.IDENTITY)} />}
      {view === VIEW.WALLET && (
        <Wallet wallet={wallet} busy={busy} onInvest={startPurchase} onOpenOrder={openOrder} onReviewRedeem={reviewRedeem} onOpenRedemption={openRedemption} onSignOut={signOut} />
      )}
      {view === VIEW.OFFER && (
        <Offer quantity={quantity} busy={busy} onQuantityChange={setQuantity} onCreateOrder={() => act("create", VIEW.PIX, { quantity })} />
      )}
      {view === VIEW.PIX && order && (
        <Pix order={order} orderCode={orderCode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} onPay={() => act("pay", VIEW.PROCESSING)} />
      )}
      {view === VIEW.PROCESSING && order && (
        <Processing order={order} busy={busy} onViewWallet={goTo(VIEW.WALLET)} onCheckRegistration={() => act("register", VIEW.RECEIPT)} />
      )}
      {view === VIEW.RECEIPT && order && <Receipt order={order} orderCode={orderCode} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
      {view === VIEW.REDEEM && (
        <Redeem balance={wallet.balance} quantity={redeemQuantity} busy={busy} onQuantityChange={changeRedeemQuantity} onAuthorize={authorizeRedeem} />
      )}
      {view === VIEW.REDEEMED && redemption && <Redeemed redemption={redemption} busy={busy} onViewWallet={goTo(VIEW.WALLET)} />}
      {error && !dialog && <p role="alert">{error}</p>}
    </PhonePreview>
  );
}
