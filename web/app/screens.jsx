import Image from "next/image";
import lina from "../public/lina-ola.png";
import { ORDER_STATE, MAX_QUANTITY, MIN_QUANTITY, SHARE_PRICE_USD, USD_BRL_RATE } from "../lib/orders.mjs";
import { formatBrl, formatUsd, purchaseValue, redemptionValue, sharesLabel } from "./format";

const ORDER_STATUS_LABEL = {
  [ORDER_STATE.WAITING_PIX]: "Aguardando confirmação do Pix",
  [ORDER_STATE.PIX_RECEIVED]: "Pix recebido. Registrando cotas.",
  [ORDER_STATE.REGISTERED]: "Cotas registradas",
};

function Detail({ label, children }) {
  return <div className="row"><span>{label}</span><strong>{children}</strong></div>;
}

export function Button({ variant = "", children, ...props }) {
  return <button type="button" className={variant} {...props}>{children}</button>;
}

export function Welcome({ busy, onContinue }) {
  return <>
    <header className="brand"><span className="lina-mark" aria-hidden="true"><i /></span> Lina</header>
    <div className="welcome-art"><Image className="mascot" src={lina} alt="" priority /></div>
    <h1>Bem-vinda</h1><p>Acompanhe suas cotas e resgates.</p>
    <footer><Button disabled={busy} onClick={onContinue}>Continuar como Luiza Moya</Button></footer>
  </>;
}

export function Wallet({ wallet, busy, onInvest, onOpenOrder, onReviewRedeem, onOpenRedemption, onSignOut }) {
  const { balance, orders, redemptions } = wallet;
  const withState = (...states) => orders.filter(order => states.includes(order.state));
  const registered = withState(ORDER_STATE.REGISTERED);
  const inProgress = withState(ORDER_STATE.WAITING_PIX, ORDER_STATE.PIX_RECEIVED);

  return <>
    <div className="wallet-heading">
      <h1>Olá, Luiza</h1>
      <Button variant="icon-button sign-out" aria-label="Sair da conta" title="Sair" disabled={busy} onClick={onSignOut}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>
      </Button>
    </div>
    <section className="balance"><span>Saldo de cotas</span><strong>{sharesLabel(balance)}</strong></section>
    {balance > 0 && <section className="wallet-content">
      <h2>Seus investimentos</h2>
      <div className="card holding">
        <h3>Cotas Tesouro EUA</h3>
        <Detail label="Valor investido">{purchaseValue(balance)}</Detail>
        <Detail label="Valor atual estimado">{redemptionValue(balance)}</Detail>
        <Button variant="secondary" disabled={busy} onClick={onReviewRedeem}>Resgatar cotas</Button>
      </div>
    </section>}
    {registered.length > 0 && <section className="wallet-content">
      <h2>Compras concluídas</h2>
      <div className="button-list">
        {registered.map(order => (
          <Button key={order.id} variant="secondary" disabled={busy} onClick={() => onOpenOrder(order)}>Ver recibo · {sharesLabel(order.quantity)}</Button>
        ))}
      </div>
    </section>}
    {balance === 0 && registered.length === 0 && inProgress.length === 0 && <section className="wallet-content empty">
      <h2>Você ainda não tem cotas</h2><p>Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.</p>
    </section>}
    {inProgress.map(order => <section key={order.id} className={`card pending ${order.state === ORDER_STATE.PIX_RECEIVED ? "mint" : "amber"}`}>
      <h3>Compra em andamento</h3><strong>{sharesLabel(order.quantity)} · {purchaseValue(order.quantity)}</strong>
      <p>{ORDER_STATUS_LABEL[order.state]}</p>
      <Button variant="secondary" disabled={busy} onClick={() => onOpenOrder(order)}>Acompanhar pedido</Button>
    </section>)}
    {redemptions.length > 0 && <section className="wallet-content">
      <h2>Resgates</h2>
      <div className="button-list">
        {redemptions.map(item => (
          <Button key={item.id} variant="secondary" disabled={busy} onClick={() => onOpenRedemption(item)}>Ver resgate · {sharesLabel(item.quantity)}</Button>
        ))}
      </div>
    </section>}
    <footer><Button disabled={busy} onClick={onInvest}>Investir</Button></footer>
  </>;
}

export function Offer({ quantity, busy, onQuantityChange, onCreateOrder }) {
  return <>
    <h1>Cotas Tesouro EUA</h1><p className="intro">Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>{purchaseValue(1)} por cota nesta cotação</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong>{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= MAX_QUANTITY} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <Detail label="Câmbio da compra">US$ 1 = {formatBrl(USD_BRL_RATE)}</Detail>
    <Detail label="Valor convertido">{formatUsd(quantity * SHARE_PRICE_USD)}</Detail>
    <Detail label="Preço em dólar">{formatUsd(SHARE_PRICE_USD)}</Detail>
    <Detail label="Taxas">{formatBrl(0)}</Detail>
    <footer>
      <div className="purchase-total">Total a pagar<strong>{purchaseValue(quantity)}</strong></div>
      <Button disabled={busy} onClick={onCreateOrder}>Gerar Pix de {purchaseValue(quantity)}</Button>
    </footer>
  </>;
}

export function Pix({ order, orderCode, busy, onViewWallet, onPay }) {
  return <>
    <h1>Pague {purchaseValue(order.quantity)} com Pix</h1><p className="intro">Este pagamento é simulado.</p>
    <Detail label="Pedido">{orderCode}</Detail>
    <Detail label="Situação">Aguardando pagamento</Detail>
    <section className="card mint notice"><strong>Pix Copia e Cola</strong><p>000201…6304</p></section>
    <footer>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ver pedido na carteira</Button>
      <Button disabled={busy} onClick={onPay}>Simular pagamento</Button>
    </footer>
  </>;
}

export function Processing({ order, busy, onViewWallet, onCheckRegistration }) {
  return <>
    <h1>Pix recebido</h1><p className="intro">Recebemos {purchaseValue(order.quantity)}. Estamos registrando {sharesLabel(order.quantity)}.</p>
    <section className="card order-status">
      <div><strong>Pagamento</strong><span>Confirmado</span></div>
      <div><strong>Registro das cotas</strong><span>Em andamento</span></div>
    </section>
    <p>O recibo aparece quando o registro terminar.</p>
    <footer>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ir para minha carteira</Button>
      <Button disabled={busy} onClick={onCheckRegistration}>Consultar registro</Button>
    </footer>
  </>;
}

export function Receipt({ order, orderCode, busy, onViewWallet }) {
  const transactionUrl = order.chainTxHash ? `https://sepolia.etherscan.io/tx/${order.chainTxHash}` : null;
  return <>
    <h1 className="heading-alone">Você recebeu {sharesLabel(order.quantity)}</h1>
    <Detail label="Pedido">{orderCode}</Detail>
    <Detail label="Você pagou">{purchaseValue(order.quantity)}</Detail>
    <Detail label="Investimento">Cotas Tesouro EUA</Detail>
    {transactionUrl && <p className="chain-receipt">Registro na Sepolia: <a href={transactionUrl} target="_blank" rel="noreferrer">conferir transação</a></p>}
    <footer><Button disabled={busy} onClick={onViewWallet}>Ver minhas cotas</Button></footer>
  </>;
}

export function Redeem({ balance, quantity, busy, onQuantityChange, onAuthorize }) {
  return <>
    <h1>Revise seu resgate</h1><p className="intro">Escolha a quantidade e confira o valor estimado e a conta que vai receber.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>Você tem {sharesLabel(balance)} para resgatar</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong>{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= balance} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <Detail label="Você resgata">{sharesLabel(quantity)}</Detail>
    <Detail label="Valor estimado">{redemptionValue(quantity)}</Detail>
    <Detail label="Destino do Pix">Luiza Moya ••42</Detail>
    <Detail label="Prazo">Até 1 dia útil</Detail>
    <section className="card mint notice"><strong>O valor em reais pode mudar</strong><p>A estimativa depende do câmbio e do valor da cota no momento do resgate.</p></section>
    <footer><Button disabled={busy} onClick={onAuthorize}>Autorizar resgate simulado</Button></footer>
  </>;
}

export function Redeemed({ redemption, busy, onViewWallet }) {
  return <>
    <h1>Resgate concluído</h1><p>O resgate simulado de {sharesLabel(redemption.quantity)} foi registrado.</p>
    <Detail label="Valor estimado">{redemptionValue(redemption.quantity)}</Detail>
    <footer><Button disabled={busy} onClick={onViewWallet}>Voltar à carteira</Button></footer>
  </>;
}

export function IdentitySheet({ busy, error, onCancel, onConfirm }) {
  return (
    <div className="passkey-overlay" onKeyDown={event => {
      if (event.key === "Escape" && !busy) onCancel();
    }}>
      <section className="passkey-sheet" role="dialog" aria-modal="true" aria-labelledby="identity-title">
        <span className="sheet-handle" aria-hidden="true" />
        <span className="sheet-key" aria-hidden="true"><i /></span>
        <h1 id="identity-title">Confirme sua identidade</h1>
        <p>Entre com o perfil de demonstração da Luiza Moya.</p>
        {error && <p role="alert">{error}</p>}
        <div className="sheet-actions">
          <Button variant="sheet-cancel" autoFocus disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button variant="sheet-confirm" disabled={busy} onClick={onConfirm}>Confirmar</Button>
        </div>
      </section>
    </div>
  );
}
