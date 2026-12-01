"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import lina from "../public/lina-ola.png";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = quantity => currency.format(quantity * 50);
const shares = quantity => `${quantity} ${quantity === 1 ? "cota" : "cotas"}`;
const statuses = {
  waiting_pix: "Aguardando confirmação do Pix",
  pix_received: "Pix recebido. Registrando cotas.",
  registered: "Cotas registradas",
  redeemed: "Resgate concluído",
};

export default function Lina() {
  const [view, setView] = useState("loading");
  const [wallet, setWallet] = useState({ balance: 0, orders: [] });
  const [quantity, setQuantity] = useState(1);
  const [orderId, setOrderId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const order = wallet.orders.find(item => item.id === orderId);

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
    setView({ waiting_pix: "pix", pix_received: "processing", registered: "receipt", redeemed: "redeemed" }[item.state]);
  }
  return (
    <main className={`phone ${view === "welcome" ? "welcome" : ""}`}>
      <header>
        <span className="brand"><b>L</b> Lina</span>
        <span className="demo">Demonstração</span>
      </header>
      {view === "loading" && <p>Carregando…</p>}
      {view === "welcome" && <>
        <Image className="mascot" src={lina} alt="" priority />
        <h1>Bem-vinda</h1><p>Acompanhe suas cotas e resgates.</p>
        <footer>{primary("Continuar como Luiza Moya", () => setView("identity"))}</footer>
      </>}
      {view === "identity" && <>
        <h1>Confirme sua identidade</h1><p>Entre com o perfil de demonstração da Luiza Moya.</p>
        <footer>{primary("Confirmar", () => act("signIn", "wallet"))}{primary("Cancelar", () => setView("welcome"), "secondary")}</footer>
      </>}
      {view === "wallet" && <>
        <h1>Minha carteira</h1><p>Olá, Luiza</p>
        <section className="balance"><span>Saldo disponível</span><strong>{shares(wallet.balance)}</strong></section>
        {wallet.orders.map(item => (
          <section key={item.id} className="card">
            <strong>{shares(item.quantity)} · {money(item.quantity)}</strong><p>{statuses[item.state]}</p>
            {primary(item.state === "registered" ? "Ver recibo" : "Acompanhar pedido", () => open(item), "secondary")}
            {item.state === "registered" && primary("Resgatar", () => { setOrderId(item.id); setView("redeem"); }, "quiet")}
          </section>
        ))}
        <footer>{primary("Investir", () => { setQuantity(1); setView("offer"); })}</footer>
      </>}
      {view === "offer" && <>
        <h1>Cotas Tesouro EUA</h1><p>Cada cota representa uma parte de uma carteira fictícia de títulos do Tesouro dos Estados Unidos.</p>
        <section className="card mint"><strong>Quantidade de cotas</strong><p>{money(1)} por cota nesta cotação</p>
          <div className="stepper"><button aria-label="Diminuir quantidade" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}>−</button><strong>{quantity}</strong><button aria-label="Aumentar quantidade" disabled={quantity === 10} onClick={() => setQuantity(quantity + 1)}>+</button></div>
        </section>
        <footer><div className="row">Total a pagar<strong>{money(quantity)}</strong></div>{primary(`Gerar Pix de ${money(quantity)}`, () => act("create", "pix", { quantity }))}{primary("Voltar à carteira", () => setView("wallet"), "quiet")}</footer>
      </>}
      {view === "pix" && order && <>
        <h1>Pague {money(order.quantity)} com Pix</h1><p>Este pagamento é simulado.</p>
        <section className="card mint"><strong>Pix aguardando pagamento</strong><p>Pedido {order.id.slice(0, 8).toUpperCase()}</p></section>
        <footer>{primary("Simular pagamento", () => act("pay", "processing"))}{primary("Ver pedido na carteira", () => setView("wallet"), "secondary")}</footer>
      </>}
      {view === "processing" && order && <>
        <h1>Pix recebido</h1><p>Recebemos {money(order.quantity)}. Estamos registrando {shares(order.quantity)}.</p>
        <section className="card mint"><strong>Pagamento confirmado</strong><p>Registro das cotas em andamento</p></section>
        <footer>{primary("Consultar registro", () => act("register", "receipt"))}{primary("Ir para minha carteira", () => setView("wallet"), "secondary")}</footer>
      </>}
      {view === "receipt" && order && <>
        <h1>Você recebeu {shares(order.quantity)}</h1><p>Compra concluída</p>
        <div className="row">Pedido<strong>{order.id.slice(0, 8).toUpperCase()}</strong></div>
        <div className="row">Você pagou<strong>{money(order.quantity)}</strong></div>
        <div className="row">Investimento<strong>Cotas Tesouro EUA</strong></div>
        <footer>{primary("Ver minhas cotas", () => setView("wallet"))}</footer>
      </>}
      {view === "redeem" && order && <>
        <h1>Revise seu resgate</h1>
        <div className="row">Quantidade<strong>{shares(order.quantity)}</strong></div>
        <div className="row">Valor estimado<strong>{currency.format(order.quantity * 48.5)}</strong></div>
        <div className="row">Destino<strong>Luiza Moya ••42</strong></div>
        <footer>{primary("Autorizar resgate simulado", () => act("redeem", "redeemed"))}{primary("Cancelar", () => setView("wallet"), "secondary")}</footer>
      </>}
      {view === "redeemed" && <><h1>Resgate concluído</h1><p>O resgate simulado foi registrado.</p><footer>{primary("Voltar à carteira", () => setView("wallet"))}</footer></>}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
