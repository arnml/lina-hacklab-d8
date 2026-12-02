import Image from "next/image";
import { useEffect, useState } from "react";
import lina from "../public/lina-ola.png";
import { ORDER_STATE, MAX_QUANTITY, MIN_QUANTITY, SHARE_PRICE_USD, SHARE_REDEMPTION_VALUE_BRL, USD_BRL_RATE } from "../lib/orders.mjs";
import { formatBrl, formatUsd, purchaseValue, redemptionValue, sharesLabel } from "./format";

const ORDER_STATUS_LABEL = {
  [ORDER_STATE.WAITING_PIX]: "Aguardando confirmação do Pix",
  [ORDER_STATE.PIX_RECEIVED]: "Pix recebido. Falta registrar as cotas.",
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
    <h1>Bem-vinda</h1><p>Escolha uma conta para conhecer a Lina. A demonstração não usa dinheiro real.</p>
    <div className="profile-choice" role="group" aria-label="Entrar em uma conta demonstrativa">
      <Button variant="login-option" disabled={busy} onClick={() => onContinue("luiza")}>Entrar como Luiza Moya</Button>
      <Button variant="login-option" disabled={busy} onClick={() => onContinue("guardian")}>Entrar como pessoa de confiança</Button>
    </div>
  </>;
}

export function Wallet({ wallet, busy, onInvest, onOpenOrder, onReviewRedeem, onReviewTransfer, onOpenRedemption, onSwitchProfile, onStartRecovery, onApproveRecovery, onCancelRecovery, onCompleteRecovery, onSignOut }) {
  const { balance, orders, redemptions, transfers = [], profile, dailyLimit, recovery } = wallet;
  const isSepolia = wallet.chainMode === "sepolia";
  const canUseDemoActions = wallet.chainMode === "simulation" || isSepolia;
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
    <Button variant="profile-switch" disabled={busy} onClick={() => onSwitchProfile(otherProfile)}>Trocar perfil de demonstração</Button>
    <section className="balance"><span>{isSepolia ? "Saldo disponível na demonstração" : "Saldo de cotas"}</span><strong>{sharesLabel(balance)}</strong></section>
    {canUseDemoActions && <section className="daily-limit"><span>Limite desta conta hoje: {sharesLabel(dailyLimit?.remaining ?? 5)} para resgates e transferências · renova à meia-noite de Brasília</span></section>}
    {isSepolia && <section className="card notice wallet-info" aria-label="O que é real nesta demonstração"><strong>Compra na Sepolia; saídas simuladas</strong><p>A compra da Luiza tem registro verificável na rede. Resgates e transferências atualizam apenas este saldo da demonstração: os tokens na Sepolia não mudam, e o Pix de resgate não é enviado. A recuperação de conta não está disponível na Sepolia.</p></section>}
    {wallet.chainMode === "invalid" && <section className="card notice"><strong>Ações da carteira indisponíveis</strong><p>A configuração da rede precisa ser corrigida antes de comprar, resgatar, transferir cotas ou recuperar a conta.</p></section>}
    {balance > 0 && <section className="wallet-content">
      <h2>Seus investimentos</h2>
      <div className="card holding">
        <h3>Cotas Tesouro EUA</h3>
        <Detail label="Valor de referência na compra">{purchaseValue(balance)}</Detail>
        <Detail label="Valor atual estimado">{redemptionValue(balance)}</Detail>
        <Button variant="secondary" disabled={busy || !dailyLimit?.remaining || !canUseDemoActions} onClick={onReviewTransfer}>Transferir cotas para {otherName}</Button>
        <Button variant="secondary" disabled={busy || !dailyLimit?.remaining || !canUseDemoActions} onClick={onReviewRedeem}>Resgatar cotas</Button>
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
    {(registered.length > 0 || redemptions.length > 0 || transfers.length > 0) && <details className="wallet-content activity">
      <summary>Atividade recente</summary>
      {registered.length > 0 && <div className="activity-group"><h3>Compras concluídas</h3><div className="button-list">{registered.map(order => <Button key={order.id} variant="secondary" disabled={busy} onClick={() => onOpenOrder(order)}>Ver recibo · {sharesLabel(order.quantity)}</Button>)}</div></div>}
      {redemptions.length > 0 && <div className="activity-group"><h3>Resgates</h3><div className="button-list">{redemptions.map(item => <Button key={item.id} variant="secondary" disabled={busy} onClick={() => onOpenRedemption(item)}>Ver resgate · {sharesLabel(item.quantity)} · {REDEMPTION_STATUS[item.state] || "Conferir etapa"}</Button>)}</div></div>}
      {transfers.length > 0 && <div className="activity-group"><h3>Transferências</h3><div className="button-list">{transfers.map(item => <div className="card transfer-row" key={item.id}><strong>{item.fromIdentity === profile?.id ? `Enviadas para ${otherName}` : `Recebidas de ${otherName}`}</strong><span>{sharesLabel(item.quantity)} · registradas</span></div>)}</div></div>}
    </details>}
    {profile?.id === "luiza" && wallet.chainMode === "simulation" && (recovery && !["completed", "cancelled", "expired"].includes(recovery.state) ? <section className="wallet-content recovery-card">
      <h2>Perdeu acesso ao aparelho?</h2>
      <RecoveryStatus recovery={recovery} busy={busy} onCancel={onCancelRecovery} onComplete={onCompleteRecovery} />
    </section> : <details className="wallet-content wallet-info"><summary>Recuperação de conta</summary>{recovery && <p>Recuperação simulada {recovery.state === "completed" ? "concluída" : recovery.state === "cancelled" ? "cancelada" : "expirada"}.</p>}<p>A pessoa de confiança pode aprovar a recuperação simulada desta conta.</p><Button variant="secondary" disabled={busy} onClick={onStartRecovery}>Iniciar recuperação</Button></details>)}
    {profile?.id === "guardian" && wallet.chainMode === "simulation" && recovery?.state === "waiting_guardian" && <section className="card recovery-card">
      <h2>Pedido de recuperação</h2><p>Luiza solicitou acesso em outro aparelho: {recovery.deviceLabel}.</p>
      <Button disabled={busy} onClick={onApproveRecovery}>Aprovar recuperação simulada</Button>
    </section>}
    {profile?.id === "guardian" && wallet.chainMode === "simulation" && recovery?.state === "waiting_delay" && <section className="card recovery-card">
      <h2>Recuperação aprovada</h2><p>A janela de segurança está ativa. Luiza ainda pode cancelar o pedido.</p>
    </section>}
    <footer><Button disabled={busy || (!inProgress.length && (wallet.chainMode === "invalid" || (profile?.id === "guardian" && isSepolia)))} onClick={inProgress.length ? () => onOpenOrder(inProgress[0]) : onInvest}>{inProgress.length ? "Acompanhar pedido" : profile?.id === "guardian" && isSepolia ? "Compra disponível no perfil de Luiza" : wallet.chainMode === "invalid" ? "Compra indisponível" : "Comprar cotas"}</Button></footer>
  </>;
}

const REDEMPTION_STATUS = Object.freeze({
  locked: "Cotas bloqueadas",
  verified: "Pedido conferido",
  pix_credited: "Pix liberado",
  finalized: "Cotas finalizadas",
  cancelled: "Cancelado",
  failed: "Não concluído; cotas devolvidas",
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

export function Offer({ quantity, chainMode = "simulation", busy, onQuantityChange, onCreateOrder }) {
  return <>
    <h1>Cotas Tesouro EUA</h1><p className="intro">Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>{purchaseValue(1)} por cota nesta cotação</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong>{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= MAX_QUANTITY} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <details className="quote-details"><summary>Ver detalhes da cotação</summary>
      <Detail label="Câmbio">US$ 1 = {formatBrl(USD_BRL_RATE)}</Detail>
      <Detail label="Preço por cota">{formatUsd(SHARE_PRICE_USD)}</Detail>
      <Detail label="Taxas">{formatBrl(0)}</Detail>
    </details>
    {chainMode === "invalid" && <section className="card notice"><strong>Compra indisponível</strong><p>A configuração da rede precisa ser corrigida antes de gerar um Pix.</p></section>}
    <footer>
      <div className="purchase-total">Total a pagar<strong>{purchaseValue(quantity)}</strong></div>
      <Button disabled={busy || chainMode === "invalid"} onClick={onCreateOrder}>Gerar Pix de {purchaseValue(quantity)}</Button>
    </footer>
  </>;
}

export function Pix({ order, orderCode, busy, onViewWallet, onPay }) {
  return <>
    <h1>Pague {purchaseValue(order.quantity)} com Pix</h1><p className="intro">Demonstração: nenhum Pix real será enviado.</p>
    <Detail label="Pedido">{orderCode}</Detail>
    <Detail label="Situação">Aguardando pagamento</Detail>
    <footer>
      <Button disabled={busy} onClick={onPay}>Confirmar Pix de demonstração</Button>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ver pedido na carteira</Button>
    </footer>
  </>;
}

export function Processing({ order, chainMode = "simulation", busy, onViewWallet, onCheckRegistration }) {
  return <>
    <h1>Pix recebido</h1><p className="intro">Recebemos {purchaseValue(order.quantity)}. {chainMode === "invalid" ? "Seu pedido está salvo, mas o registro está indisponível enquanto a rede é corrigida." : `Toque em “Consultar registro” para iniciar ou retomar o registro de ${sharesLabel(order.quantity)}.`}</p>
    <section className="card order-status" role="status" aria-live="polite">
      <div><strong>Pagamento</strong><span>Confirmado</span></div>
      <div><strong>Registro das cotas</strong><span>{chainMode === "invalid" ? "Indisponível" : "Aguardando consulta"}</span></div>
    </section>
    {chainMode !== "invalid" && <p>Se a consulta falhar, tente novamente. O mesmo pedido será retomado; não gere outro Pix.</p>}
    <footer>
      <Button disabled={busy || chainMode === "invalid"} onClick={onCheckRegistration}>Consultar registro</Button>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ir para minha carteira</Button>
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
    {transactionUrl && <p className="chain-receipt">Registro público da compra na rede de teste Sepolia: <a href={transactionUrl} target="_blank" rel="noreferrer">conferir registro (abre em nova aba)</a></p>}
    <footer><Button disabled={busy} onClick={onViewWallet}>Ver minhas cotas</Button></footer>
  </>;
}

export function Redeem({ balance, quantity, dailyLimit, pixDestination, chainMode = "simulation", busy, onQuantityChange, onAuthorize }) {
  return <>
    <h1>Revise seu resgate</h1><p className="intro">Escolha a quantidade e confira o valor estimado e a conta que vai receber.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>Você tem {sharesLabel(balance)} · limite de hoje: {sharesLabel(dailyLimit?.remaining ?? 5)}</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong aria-live="polite">{quantity}</strong>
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
    {chainMode === "sepolia" && <section className="card notice"><strong>Resgate simulado</strong><p>O Pix não será enviado de verdade e os tokens na Sepolia não serão alterados.</p></section>}
    {chainMode === "invalid" && <section className="card notice"><strong>Resgate indisponível</strong><p>A configuração da rede precisa ser corrigida antes de concluir o resgate.</p></section>}
    {chainMode === "simulation" && <p className="simulation-label">Demonstração: o Pix de volta não será enviado de verdade.</p>}
    <footer><Button disabled={busy || chainMode === "invalid" || quantity < MIN_QUANTITY || quantity > balance || quantity > (dailyLimit?.remaining ?? 5)} onClick={onAuthorize}>Confirmar resgate de {sharesLabel(quantity)}</Button></footer>
  </>;
}

export function Transfer({ balance, quantity, receiver, dailyLimit, chainMode = "simulation", busy, onQuantityChange, onAuthorize }) {
  const remaining = Math.max(0, (dailyLimit?.remaining ?? 5) - quantity);
  return <>
    <h1>Revise a transferência</h1><p className="intro">Confira as cotas e a pessoa que vai receber antes de autorizar.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>Você tem {sharesLabel(balance)} para transferir</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong aria-live="polite">{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= balance || quantity >= (dailyLimit?.remaining ?? 5)} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <Detail label="Valor equivalente (estimado)">{redemptionValue(quantity)}</Detail>
    <Detail label="Carteira de destino">{receiver}</Detail>
    <Detail label="Limite restante depois">{sharesLabel(remaining)}</Detail>
    <section className="card mint notice"><strong>Transferência de demonstração</strong><p>As cotas chegam à carteira da outra pessoa na hora. {chainMode === "sepolia" ? "O saldo na Sepolia não muda." : "Nenhum dinheiro real é movimentado."} Limite diário: {sharesLabel(dailyLimit?.limit ?? 5)}.</p></section>
    {chainMode === "invalid" && <section className="card notice"><strong>Transferência indisponível</strong><p>A configuração da rede precisa ser corrigida antes de concluir a transferência.</p></section>}
    <footer><Button disabled={busy || chainMode === "invalid" || quantity < MIN_QUANTITY || quantity > balance || quantity > (dailyLimit?.remaining ?? 5)} onClick={onAuthorize}>Transferir {sharesLabel(quantity)}</Button></footer>
  </>;
}

export function Transferred({ quantity, receiver, chainMode = "simulation", busy, onViewWallet }) {
  const destination = receiver === "Pessoa de confiança" ? "a pessoa de confiança" : receiver;
  return <><h1>Transferência concluída</h1><p className="intro" role="status" aria-live="polite">Enviamos {sharesLabel(quantity)} para a carteira de {destination}. A pessoa não precisa aceitar.</p>
    <Detail label="Situação">Registrada na demonstração</Detail>
    {chainMode === "sepolia" && <section className="card notice"><strong>Somente na demonstração</strong><p>O saldo da Lina foi atualizado. Os tokens na Sepolia continuam na carteira original.</p></section>}
    <footer><Button disabled={busy} onClick={onViewWallet}>Voltar à carteira</Button></footer></>;
}

const SAGA_COPY = Object.freeze({
  locked: ["Cotas bloqueadas", "As cotas ficam reservadas enquanto o pedido é conferido."],
  verified: ["Pedido conferido", "Quantidade, valor e destino foram validados."],
  pix_credited: ["Pagamento registrado", "O Pix foi registrado uma vez. Falta finalizar as cotas."],
  finalized: ["Resgate concluído", "As cotas foram finalizadas e o pagamento simulado foi registrado."],
  cancelled: ["Resgate cancelado", "As cotas foram devolvidas porque o pagamento ainda não havia sido liberado."],
  failed: ["Resgate não concluído", "A operação falhou e as cotas foram devolvidas à carteira."],
});

export function RedemptionProgress({ redemption, chainMode = "simulation", busy, onAdvance, onCancel, onViewWallet }) {
  const [title, description] = SAGA_COPY[redemption.state] || ["Resgate em andamento", "Consulte novamente para continuar o mesmo pedido."];
  const stages = [
    { label: ["cancelled", "failed"].includes(redemption.state) ? "Cotas devolvidas" : "Cotas reservadas", done: true, current: false },
    { label: "Pedido conferido", done: ["verified", "pix_credited", "finalized"].includes(redemption.state), current: redemption.state === "locked" },
    { label: "Pagamento Pix", done: ["pix_credited", "finalized"].includes(redemption.state), current: redemption.state === "verified" },
    { label: "Cotas finalizadas", done: redemption.state === "finalized", current: redemption.state === "pix_credited" },
  ];
  const next = { locked: "Conferir pedido", verified: "Liberar Pix simulado", pix_credited: "Finalizar cotas" }[redemption.state];
  const cancellable = ["locked", "verified"].includes(redemption.state);
  return <>
    <h1>{title}</h1><p className="intro">{description}</p>
    <section className="card order-status saga-status" role="status" aria-live="polite">
      {stages.map(stage => <div key={stage.label} className={stage.done ? "step-done" : stage.current ? "step-current" : "step-pending"}>
        <strong>{stage.label}</strong><span>{stage.done ? "Concluída" : stage.current ? "Agora" : ["cancelled", "failed"].includes(redemption.state) ? "Não realizada" : "A seguir"}</span>
      </div>)}
    </section>
    <Detail label="Quantidade">{sharesLabel(redemption.quantity)}</Detail>
    <Detail label="Valor estimado">{formatBrl((redemption.valueBrl ?? redemption.quantity * SHARE_REDEMPTION_VALUE_BRL * 100) / 100)}</Detail>
    <Detail label="Destino">{redemption.pixDestination || "Luiza Moya ••42"}</Detail>
    {chainMode === "sepolia"
      ? <p className="simulation-label">Resgate simulado. O Pix não é enviado e os tokens na Sepolia não mudam.</p>
      : <p className="simulation-label">Estas etapas são uma simulação.</p>}
    {next && chainMode === "invalid" && <section className="card notice"><strong>Resgate indisponível</strong><p>A configuração da rede precisa ser corrigida antes de concluir o resgate.</p></section>}
    <footer>
      {next && <Button disabled={busy || chainMode === "invalid"} onClick={onAdvance}>{next}</Button>}
      {next && <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Continuar depois</Button>}
      {cancellable && chainMode !== "invalid" && <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancelar e devolver cotas</Button>}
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
        <h1 id="identity-title">Entrar como {identityName}</h1>
        <p>Este perfil é demonstrativo. Nenhuma senha ou biometria é verificada.</p>
        {error && <p role="alert">{error}</p>}
        <div className="sheet-actions">
          <Button variant="sheet-cancel" autoFocus disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button variant="sheet-confirm" disabled={busy} onClick={onConfirm}>Entrar na demonstração</Button>
        </div>
      </section>
    </div>
  );
}
