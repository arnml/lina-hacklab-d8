import Image from "next/image";
import { useEffect, useState } from "react";
import lina from "../public/lina-ola.png";
import { ORDER_STATE, MAX_QUANTITY, MIN_QUANTITY, SHARE_PRICE_USD, SHARE_REDEMPTION_VALUE_BRL, USD_BRL_RATE } from "../lib/orders.mjs";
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

export function Welcome({ busy, profileId, onProfileChange, onContinue }) {
  return <>
    <header className="brand"><span className="lina-mark" aria-hidden="true"><i /></span> Lina</header>
    <div className="welcome-art"><Image className="mascot" src={lina} alt="" priority /></div>
    <h1>Bem-vinda</h1><p>Escolha um dos dois perfis prontos para conhecer a demonstração.</p>
    <div className="profile-choice" role="group" aria-label="Escolha uma conta de demonstração">
      <Button aria-pressed={profileId === "luiza"} variant={profileId === "luiza" ? "profile-choice selected" : "profile-choice"} onClick={() => onProfileChange("luiza")}>Luiza Moya</Button>
      <Button aria-pressed={profileId === "guardian"} variant={profileId === "guardian" ? "profile-choice selected" : "profile-choice"} onClick={() => onProfileChange("guardian")}>Pessoa de confiança</Button>
    </div>
    <footer><Button disabled={busy} onClick={onContinue}>Continuar como {profileId === "luiza" ? "Luiza" : "pessoa de confiança"}</Button></footer>
  </>;
}

export function Wallet({ wallet, busy, onInvest, onOpenOrder, onReviewRedeem, onReviewTransfer, onOpenRedemption, onSwitchProfile, onStartRecovery, onApproveRecovery, onCancelRecovery, onCompleteRecovery, onSignOut }) {
  const { balance, orders, redemptions, transfers = [], profile, dailyLimit, recovery } = wallet;
  const isSepolia = wallet.chainMode === "sepolia";
  const otherProfile = profile?.id === "luiza" ? "guardian" : "luiza";
  const otherName = otherProfile === "guardian" ? "Pessoa de confiança" : "Luiza Moya";
  const withState = (...states) => orders.filter(order => states.includes(order.state));
  const registered = withState(ORDER_STATE.REGISTERED);
  const inProgress = withState(ORDER_STATE.WAITING_PIX, ORDER_STATE.PIX_RECEIVED);

  return <>
    <div className="wallet-heading">
      <h1>Olá, {profile?.id === "guardian" ? "pessoa de confiança" : "Luiza"}</h1>
      <Button variant="icon-button sign-out" aria-label="Sair da conta" title="Sair" disabled={busy} onClick={onSignOut}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>
      </Button>
    </div>
    <Button variant="profile-switch" disabled={busy} onClick={() => onSwitchProfile(otherProfile)}>Alternar perfil demonstrativo para {otherName}</Button>
    <section className="balance"><span>{wallet.chainMode === "sepolia" ? "Cotas registradas na Sepolia" : "Saldo de cotas"}</span><strong>{sharesLabel(balance)}</strong></section>
    <section className="daily-limit"><strong>Limite diário de saídas</strong><span>{sharesLabel(dailyLimit?.remaining ?? 5)} restantes de 5</span><small>Transferências e resgates simulados · reinicia à meia-noite de Brasília</small></section>
    {isSepolia && <section className="card notice"><strong>O que acontece na testnet</strong><p>A compra de Luiza registra cotas na Sepolia. Transferências, resgates e recuperação podem ser explorados nesta demonstração, mas são simulados e não movimentam tokens na rede.</p></section>}
    {wallet.chainMode === "invalid" && <section className="card notice"><strong>Registro de compras indisponível</strong><p>A configuração da rede precisa ser corrigida. Você ainda pode explorar transferências e resgates simulados.</p></section>}
    {balance > 0 && <section className="wallet-content">
      <h2>Seus investimentos</h2>
      <div className="card holding">
        <h3>Cotas Tesouro EUA</h3>
        <Detail label="Valor investido">{purchaseValue(balance)}</Detail>
        <Detail label="Valor atual estimado">{redemptionValue(balance)}</Detail>
        <Button variant="secondary" disabled={busy || !dailyLimit?.remaining} onClick={onReviewTransfer}>Transferir cotas para {otherName}</Button>
        <Button variant="secondary" disabled={busy || !dailyLimit?.remaining} onClick={onReviewRedeem}>Resgatar cotas</Button>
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
      <h2>Resgates e pagamentos</h2>
      <div className="button-list">
        {redemptions.map(item => (
          <Button key={item.id} variant="secondary" disabled={busy} onClick={() => onOpenRedemption(item)}>Ver resgate · {sharesLabel(item.quantity)} · {REDEMPTION_STATUS[item.state] || "Conferir etapa"}</Button>
        ))}
      </div>
    </section>}
    {transfers.length > 0 && <section className="wallet-content">
      <h2>Transferências</h2>
      <div className="button-list">{transfers.map(item => <div className="card transfer-row" key={item.id}>
        <strong>{item.fromIdentity === profile?.id ? `Enviadas para ${otherName}` : `Recebidas de ${otherName}`}</strong>
        <span>{sharesLabel(item.quantity)} · registradas</span>
      </div>)}</div>
    </section>}
    {profile?.id === "luiza" && <section className="wallet-content recovery-card">
      <h2>Perdeu acesso ao aparelho?</h2>
      {!recovery || ["completed", "cancelled", "expired"].includes(recovery.state)
        ? <><p>A pessoa de confiança pode aprovar a recuperação simulada desta conta.</p><Button variant="secondary" disabled={busy} onClick={onStartRecovery}>Iniciar recuperação</Button></>
        : <RecoveryStatus recovery={recovery} busy={busy} onCancel={onCancelRecovery} onComplete={onCompleteRecovery} />}
    </section>}
    {profile?.id === "guardian" && recovery?.state === "waiting_guardian" && <section className="card recovery-card">
      <h2>Pedido de recuperação</h2><p>Luiza solicitou acesso em outro aparelho: {recovery.deviceLabel}.</p>
      <Button disabled={busy} onClick={onApproveRecovery}>Aprovar recuperação simulada</Button>
    </section>}
    {profile?.id === "guardian" && recovery?.state === "waiting_delay" && <section className="card recovery-card">
      <h2>Recuperação aprovada</h2><p>A janela de segurança está ativa. Luiza ainda pode cancelar o pedido.</p>
    </section>}
    <footer><Button disabled={busy || (profile?.id === "guardian" && isSepolia)} onClick={onInvest}>{profile?.id === "guardian" && isSepolia ? "Compra disponível no perfil de Luiza" : "Investir"}</Button></footer>
  </>;
}

const REDEMPTION_STATUS = Object.freeze({
  locked: "Cotas bloqueadas",
  verified: "Pedido conferido",
  pix_credited: "Pix liberado",
  finalized: "Cotas finalizadas",
  cancelled: "Cancelado",
});

function RecoveryStatus({ recovery, busy, onCancel, onComplete }) {
  if (recovery.state === "waiting_guardian") return <><p>Aguardando a aprovação simulada da pessoa de confiança para {recovery.deviceLabel}.</p><p>Até lá, esta carteira continua sob controle do aparelho atual.</p></>;
  if (recovery.state === "waiting_delay") {
    return <RecoveryDelay recovery={recovery} busy={busy} onCancel={onCancel} onComplete={onComplete} />;
  }
  return <><p>Recuperação simulada {recovery.state === "completed" ? "concluída" : recovery.state === "cancelled" ? "cancelada" : "expirada"}. Nenhuma passkey real foi trocada.</p></>;
}

function RecoveryDelay({ recovery, busy, onCancel, onComplete }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const secondsLeft = Math.max(0, Math.ceil((new Date(recovery.executeAt).getTime() - now) / 1000));
  const ready = secondsLeft === 0;
  const timeLeft = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;
  return <><p>A pessoa de confiança aprovou a recuperação simulada para {recovery.deviceLabel}. A carteira e as cotas serão preservadas na demonstração.</p>
      <Detail label="Disponível para concluir">{ready ? "Agora" : `em ${timeLeft}`}</Detail>
      {ready ? <Button disabled={busy} onClick={onComplete}>Concluir recuperação simulada</Button> : <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancelar recuperação</Button>}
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
    <section className="card mint notice"><strong>Pagamento demonstrativo</strong><p>Nenhum Pix real será enviado. Para continuar a simulação, confirme o pagamento abaixo.</p></section>
    <footer>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ver pedido na carteira</Button>
      <Button disabled={busy} onClick={onPay}>Simular pagamento</Button>
    </footer>
  </>;
}

export function Processing({ order, busy, onViewWallet, onCheckRegistration }) {
  return <>
    <h1>Pix recebido</h1><p className="intro">Recebemos {purchaseValue(order.quantity)}. Estamos registrando {sharesLabel(order.quantity)}.</p>
    <section className="card order-status" role="status" aria-live="polite">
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

export function Redeem({ balance, quantity, dailyLimit, pixDestination, busy, onQuantityChange, onAuthorize }) {
  return <>
    <h1>Revise seu resgate</h1><p className="intro">Escolha a quantidade e confira o valor estimado e a conta que vai receber.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>Você tem {sharesLabel(balance)} para resgatar</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong>{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= balance || quantity >= (dailyLimit?.remaining ?? 5)} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <Detail label="Você resgata">{sharesLabel(quantity)}</Detail>
    <Detail label="Valor estimado">{redemptionValue(quantity)}</Detail>
    <Detail label="Destino do Pix">{pixDestination}</Detail>
    <Detail label="Limite restante depois">{sharesLabel(Math.max(0, (dailyLimit?.remaining ?? 5) - quantity))}</Detail>
    {dailyLimit?.remaining === 0 && <p className="limit-exhausted">Você já usou o limite de saídas de hoje.</p>}
    <Detail label="Prazo">Até 1 dia útil</Detail>
    <section className="card mint notice"><strong>O valor em reais pode mudar</strong><p>A estimativa depende do câmbio e do valor da cota no momento do resgate.</p></section>
    <footer><Button disabled={busy || quantity > balance || quantity > (dailyLimit?.remaining ?? 5)} onClick={onAuthorize}>Confirmar resgate simulado</Button></footer>
  </>;
}

export function Transfer({ balance, quantity, receiver, dailyLimit, busy, onQuantityChange, onAuthorize }) {
  const remaining = Math.max(0, (dailyLimit?.remaining ?? 5) - quantity);
  return <>
    <h1>Revise a transferência</h1><p className="intro">Confira as cotas e a pessoa que vai receber antes de autorizar.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>Você tem {sharesLabel(balance)} para transferir</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong>{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= balance || quantity >= (dailyLimit?.remaining ?? 5)} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <Detail label="Ação">Transferir cotas</Detail>
    <Detail label="Valor estimado">{redemptionValue(quantity)}</Detail>
    <Detail label="Destino">{receiver}</Detail>
    <Detail label="Limite restante depois">{sharesLabel(remaining)}</Detail>
    <section className="card mint notice"><strong>Transferência de demonstração</strong><p>A pessoa recebe as cotas na hora. A operação usa o limite diário de 5 cotas.</p></section>
    <footer><Button disabled={busy || quantity > balance || quantity > (dailyLimit?.remaining ?? 5)} onClick={onAuthorize}>Confirmar transferência simulada</Button></footer>
  </>;
}

export function Transferred({ quantity, receiver, busy, onViewWallet }) {
  return <><h1>Transferência concluída</h1><p className="intro">{sharesLabel(quantity)} chegaram à carteira de {receiver}.</p>
    <Detail label="Situação">Registrada na demonstração</Detail>
    <footer><Button disabled={busy} onClick={onViewWallet}>Voltar à carteira</Button></footer></>;
}

const SAGA_COPY = Object.freeze({
  locked: ["Cotas bloqueadas", "As cotas ficam reservadas enquanto o pedido é conferido."],
  verified: ["Pedido conferido", "Quantidade, valor e destino foram validados."],
  pix_credited: ["Pix simulado liberado", "O lançamento foi gravado uma única vez. As cotas aguardam finalização."],
  finalized: ["Resgate concluído", "As cotas foram finalizadas e o pagamento simulado foi registrado."],
  cancelled: ["Resgate cancelado", "As cotas foram devolvidas porque o pagamento ainda não havia sido liberado."],
});

export function RedemptionProgress({ redemption, busy, onAdvance, onCancel, onViewWallet }) {
  const [title, description] = SAGA_COPY[redemption.state] || ["Resgate em andamento", "Consulte novamente para continuar o mesmo pedido."];
  const next = { locked: "Conferir pedido", verified: "Liberar Pix simulado", pix_credited: "Finalizar cotas" }[redemption.state];
  const cancellable = ["locked", "verified"].includes(redemption.state);
  return <>
    <h1>{title}</h1><p className="intro">{description}</p>
    <section className="card order-status saga-status">
      <div><strong>Cotas bloqueadas</strong><span>{redemption.state === "cancelled" ? "Canceladas" : "Quantidade reservada"}</span></div>
      <div><strong>Verificação do pedido</strong><span>{["verified", "pix_credited", "finalized"].includes(redemption.state) ? "Concluída" : "Aguardando"}</span></div>
      <div><strong>Pagamento Pix</strong><span>{["pix_credited", "finalized"].includes(redemption.state) ? "Liberado na simulação" : "Ainda não liberado"}</span></div>
      <div><strong>Finalização</strong><span>{redemption.state === "finalized" ? "Concluída" : "Pendente"}</span></div>
    </section>
    <Detail label="Quantidade">{sharesLabel(redemption.quantity)}</Detail>
    <Detail label="Valor estimado">{formatBrl((redemption.valueBrl ?? redemption.quantity * SHARE_REDEMPTION_VALUE_BRL * 100) / 100)}</Detail>
    <Detail label="Destino">{redemption.pixDestination || "Luiza Moya ••42"}</Detail>
    <p className="simulation-label">Etapas da saga apresentadas em modo de demonstração.</p>
    <footer>
      {next && <Button disabled={busy} onClick={onAdvance}>{next}</Button>}
      {cancellable && <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancelar e devolver cotas</Button>}
      {!next && <Button disabled={busy} onClick={onViewWallet}>Voltar à carteira</Button>}
    </footer>
  </>;
}

export function IdentitySheet({ busy, error, identityName, onCancel, onConfirm }) {
  return (
    <div className="passkey-overlay" onKeyDown={event => {
      if (event.key === "Escape" && !busy) onCancel();
    }}>
      <section className="passkey-sheet" role="dialog" aria-modal="true" aria-labelledby="identity-title">
        <span className="sheet-handle" aria-hidden="true" />
        <span className="sheet-key" aria-hidden="true"><i /></span>
        <h1 id="identity-title">Confirme sua identidade</h1>
        <p>Entre no perfil de demonstração de {identityName}. A confirmação desta tela é simulada.</p>
        {error && <p role="alert">{error}</p>}
        <div className="sheet-actions">
          <Button variant="sheet-cancel" autoFocus disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button variant="sheet-confirm" disabled={busy} onClick={onConfirm}>Confirmar</Button>
        </div>
      </section>
    </div>
  );
}
