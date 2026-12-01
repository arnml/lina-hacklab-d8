"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import lina from "../public/lina-ola.png";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = quantity => currency.format(quantity * 50);
const shares = quantity => `${quantity} ${quantity === 1 ? "cota" : "cotas"}`;
const dollars = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });
const statuses = {
  waiting_pix: "Aguardando confirmação do Pix",
  pix_received: "Pix recebido. Registrando cotas.",
  registered: "Cotas registradas",
  redeemed: "Resgate concluído",
};

function PhonePreview({ view, dialog, children }) {
  const screen = useRef(null);
  const welcome = view === "welcome" || view === "identity";

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = 0;
  }, [view]);

  return (
    <div className="preview">
      <div className={welcome ? "device device-welcome" : "device"}>
        <span className="device-controls" aria-hidden="true"><i /><i /><i /></span>
        <div className="device-screen">
          <div className="device-status" aria-hidden="true">
            <span>9:41</span>
            <span className="device-island" />
            <span className="device-indicators"><i className="device-signal" /><i className="device-battery" /></span>
          </div>
          <main ref={screen} inert={Boolean(dialog)} className={`phone view-${view}${welcome ? " welcome" : ""}`}>{children}</main>
          <div className="device-home" aria-hidden="true"><span /></div>
          {dialog}
        </div>
      </div>
    </div>
  );
}

function Detail({ label, children }) {
  return <div className="row"><span>{label}</span><strong>{children}</strong></div>;
}

export default function Lina() {
  const [view, setView] = useState("loading");
  const [wallet, setWallet] = useState({ balance: 0, orders: [] });
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const order = wallet.orders.find(item => item.id === orderId);
  const registered = wallet.orders.filter(item => item.state === "registered");
  const inProgress = wallet.orders.filter(item => item.state === "waiting_pix" || item.state === "pix_received");

  useEffect(() => {
    fetch("/api/demo").then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      setWallet(data);
      setView(data.signedIn ? "wallet" : "welcome");
    }).catch(() => setView("welcome"));
  }, []);

  async function act(action, next, extra = {}) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/demo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, orderId, ...extra }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Tente novamente.");
      setWallet(data);
      if (data.orderId) setOrderId(data.orderId);
      setView(next);
    } catch (failure) {
      setError(failure.message || "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const primary = (label, action, variant = "") =>
    <button className={variant} disabled={busy} onClick={action}>{label}</button>;
  function open(item) {
    setOrderId(item.id);
    setQuantity(item.quantity);
    setView({ waiting_pix: "pix", pix_received: "processing", registered: "receipt", redeemed: "redeemed" }[item.state]);
  }
  function reviewResgate(item) {
    setOrderId(item.id);
    setView("redeem");
  }
  const walletLink = () => setView("wallet");
  const welcome = view === "welcome" || view === "identity";
  const orderCode = order?.id.slice(0, 8).toUpperCase();
  const screenName = {
    wallet: "Minha carteira", offer: "Compra", pix: "Pagamento", processing: `Pedido ${orderCode}`,
    receipt: "Compra concluída", redeem: "Resgate", redeemed: "Resgate",
  }[view];
  const back = view === "pix" ? () => setView("offer") : ["offer", "redeem"].includes(view) ? walletLink : null;
  const dialog = view === "identity" ? (
    <div className="passkey-overlay" onKeyDown={event => {
      if (event.key === "Escape" && !busy) setView("welcome");
    }}>
      <section className="passkey-sheet" role="dialog" aria-modal="true" aria-labelledby="identity-title">
        <span className="sheet-handle" aria-hidden="true" />
        <span className="sheet-key" aria-hidden="true"><i /></span>
        <h1 id="identity-title">Confirme sua identidade</h1>
        <p>Entre com o perfil de demonstração da Luiza Moya.</p>
        {error && <p role="alert">{error}</p>}
        <div className="sheet-actions">
          <button className="sheet-cancel" autoFocus disabled={busy} onClick={() => setView("welcome")}>Cancelar</button>
          {primary("Confirmar", () => act("signIn", "wallet"), "sheet-confirm")}
        </div>
      </section>
    </div>
  ) : null;
  return (
    <PhonePreview view={view} dialog={dialog}>
      {screenName && <header className={`screen-label${back ? " has-back" : ""}`}>
        {back && <button className="back" aria-label="Voltar" onClick={back}>‹</button>}
        <span>{screenName}</span>
      </header>}
      {view === "loading" && <p>Carregando…</p>}
      {welcome && <>
        <header className="brand"><span className="lina-mark" aria-hidden="true"><i /></span> Lina</header>
        <div className="welcome-art"><Image className="mascot" src={lina} alt="" priority /></div>
        <h1>Bem-vinda</h1><p>Acompanhe suas cotas e resgates.</p>
        <footer>{primary("Continuar como Luiza Moya", () => setView("identity"))}</footer>
      </>}
      {view === "wallet" && <>
        <h1>Olá, Luiza</h1>
        <section className="balance"><span>Saldo de cotas</span><strong>{shares(wallet.balance)}</strong></section>
        {wallet.balance > 0 && <section className="wallet-content">
          <h2>Seus investimentos</h2>
          <div className="card holding">
            <h3>Cotas Tesouro EUA</h3>
            <Detail label="Valor investido">{money(wallet.balance)}</Detail>
            <Detail label="Valor atual estimado">{currency.format(wallet.balance * 48.5)}</Detail>
            {registered.length === 1 && primary("Resgatar", () => reviewResgate(registered[0]), "secondary")}
          </div>
          {registered.length === 1 && <div className="last-order"><span>Última compra concluída</span>{primary("Ver recibo", () => open(registered[0]), "secondary")}</div>}
          {registered.length > 1 && registered.map(item => <div className="last-order" key={item.id}>
            <span>{shares(item.quantity)}</span>{primary("Ver recibo", () => open(item), "secondary")}
            {primary("Resgatar", () => reviewResgate(item), "quiet")}
          </div>)}
        </section>}
        {wallet.balance === 0 && inProgress.length === 0 && <section className="wallet-content empty">
          <h2>Você ainda não tem cotas</h2><p>Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.</p>
        </section>}
        {inProgress.map(item => <section key={item.id} className={`card pending ${item.state === "pix_received" ? "mint" : "amber"}`}>
          <h3>Compra em andamento</h3><strong>{shares(item.quantity)} · {money(item.quantity)}</strong>
          <p>{statuses[item.state]}</p>{primary("Acompanhar pedido", () => open(item), "secondary")}
        </section>)}
        {wallet.orders.filter(item => item.state === "redeemed").map(item => <div className="last-order" key={item.id}>
          <span>{shares(item.quantity)} resgatadas</span>{primary("Ver resgate", () => open(item), "secondary")}
        </div>)}
        <footer>{primary("Investir", () => { setQuantity(1); setView("offer"); })}</footer>
      </>}
      {view === "offer" && <>
        <h1>Cotas Tesouro EUA</h1><p className="intro">Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.</p>
        <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>{money(1)} por cota nesta cotação</p>
          <div className="stepper"><button aria-label="Diminuir quantidade" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}>−</button><strong>{quantity}</strong><button aria-label="Aumentar quantidade" disabled={quantity === 10} onClick={() => setQuantity(quantity + 1)}>+</button></div>
        </section>
        <Detail label="Câmbio da compra">US$ 1 = R$ 5,00</Detail>
        <Detail label="Valor convertido">{dollars.format(quantity * 10)}</Detail>
        <Detail label="Preço em dólar">{dollars.format(10)}</Detail>
        <Detail label="Taxas">{money(0)}</Detail>
        <footer><div className="purchase-total">Total a pagar<strong>{money(quantity)}</strong></div>{primary(`Gerar Pix de ${money(quantity)}`, () => act("create", "pix", { quantity }))}</footer>
      </>}
      {view === "pix" && order && <>
        <h1>Pague {money(order.quantity)} com Pix</h1><p className="intro">Este pagamento é simulado.</p>
        <Detail label="Pedido">{orderCode}</Detail>
        <Detail label="Situação">Aguardando pagamento</Detail>
        <section className="card mint notice"><strong>Pix Copia e Cola</strong><p>000201…6304</p></section>
        <footer>{primary("Ver pedido na carteira", walletLink, "secondary")}{primary("Simular pagamento", () => act("pay", "processing"))}</footer>
      </>}
      {view === "processing" && order && <>
        <h1>Pix recebido</h1><p className="intro">Recebemos {money(order.quantity)}. Estamos registrando {shares(order.quantity)}.</p>
        <section className="card order-status">
          <div><strong>Pagamento</strong><span>Confirmado</span></div>
          <div><strong>Registro das cotas</strong><span>Em andamento</span></div>
        </section>
        <p>O recibo aparece quando o registro terminar.</p>
        <footer>{primary("Ir para minha carteira", walletLink, "secondary")}{primary("Consultar registro", () => act("register", "receipt"))}</footer>
      </>}
      {view === "receipt" && order && <>
        <h1 className="heading-alone">Você recebeu {shares(order.quantity)}</h1>
        <Detail label="Pedido">{orderCode}</Detail>
        <Detail label="Você pagou">{money(order.quantity)}</Detail>
        <Detail label="Investimento">Cotas Tesouro EUA</Detail>
        <footer>{primary("Ver minhas cotas", () => setView("wallet"))}</footer>
      </>}
      {view === "redeem" && order && <>
        <h1>Revise seu resgate</h1><p className="intro">Confira a quantidade, o valor estimado e a conta que vai receber.</p>
        <Detail label="Você resgata">{shares(order.quantity)}</Detail>
        <Detail label="Valor estimado">{currency.format(order.quantity * 48.5)}</Detail>
        <Detail label="Destino do Pix">Luiza Moya ••42</Detail>
        <Detail label="Prazo">Até 1 dia útil</Detail>
        <section className="card mint notice"><strong>O valor em reais pode mudar</strong><p>A estimativa depende do câmbio e do valor da cota no momento do resgate.</p></section>
        <footer>{primary("Autorizar resgate simulado", () => act("redeem", "redeemed"))}</footer>
      </>}
      {view === "redeemed" && <><h1>Resgate concluído</h1><p>O resgate simulado foi registrado.</p><footer>{primary("Voltar à carteira", () => setView("wallet"))}</footer></>}
      {error && !dialog && <p role="alert">{error}</p>}
    </PhonePreview>
  );
}
