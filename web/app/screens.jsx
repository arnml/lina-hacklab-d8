import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import waveOne from "../public/lina-wave/lina-wave-01.png";
import waveTwo from "../public/lina-wave/lina-wave-02.png";
import waveThree from "../public/lina-wave/lina-wave-03.png";
import { ORDER_STATE, MAX_QUANTITY, MIN_QUANTITY, SHARE_PRICE_USD, SHARE_REDEMPTION_VALUE_BRL, USD_BRL_RATE } from "../lib/orders.mjs";
import { formatBrl, formatUsd, purchaseValue, redemptionValue, sharesLabel } from "./format";

const WAVE_FRAMES = [waveOne, waveTwo, waveThree];
const WAVE_SEQUENCE = [0, 1, 2, 1];

const ORDER_STATUS_LABEL = {
  [ORDER_STATE.WAITING_PIX]: "Aguardando Pix",
  [ORDER_STATE.PIX_RECEIVED]: "Pix confirmado · registro pendente",
  [ORDER_STATE.REGISTERED]: "Cotas registradas",
};

function Detail({ label, children }) {
  return <div className="row"><span>{label}</span><strong>{children}</strong></div>;
}

export function Button({ variant = "", voiceAction, children, ...props }) {
  return <button type="button" className={variant} data-voice-action={voiceAction} {...props}>{children}</button>;
}

/** Compact microphone control for asking Lina a question. */
export function VoiceButton({ state = "idle", onClick }) {
  const action = state === "listening" ? "Parar de ouvir" : state === "processing" ? "Processando pergunta" : state === "speaking" ? "Parar áudio" : "Perguntar à Lina";
  const label = `${action}. Resposta em voz gerada por IA`;
  return <button type="button" className={`voice-button${state !== "idle" ? ` is-${state}` : ""}`} aria-label={label}
    title={label} onClick={onClick} disabled={state === "processing"}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {state === "listening"
        ? <rect x="8" y="8" width="8" height="8" rx="1.5" />
        : <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" /></>}
    </svg>
    <span className="voice-ai-badge" aria-hidden="true">IA</span>
  </button>;
}

export function Welcome({ busy, profileId, onContinue, onCreate }) {
  const [waveFrame, setWaveFrame] = useState(0);
  const [framesReady, setFramesReady] = useState(false);
  const name = profileId === "guardian" ? "pessoa de confiança" : "Luiza Moya";
  useEffect(() => {
    let active = true;
    Promise.all(WAVE_FRAMES.map(frame => {
      const image = new window.Image();
      image.src = frame.src;
      return image.decode().catch(() => {});
    })).then(() => { if (active) setFramesReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!framesReady || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setWaveFrame(frame => (frame + 1) % WAVE_SEQUENCE.length), 420);
    return () => window.clearInterval(timer);
  }, [framesReady]);

  return <>
    <header className="brand"><span className="lina-mark" aria-hidden="true"><i /></span> Lina</header>
    <div className="welcome-art"><Image className="mascot" src={WAVE_FRAMES[WAVE_SEQUENCE[waveFrame]]} alt="" priority /></div>
    <h1>{profileId === "guardian" ? "Olá" : "Bem-vinda, Luiza"}</h1>
    <p>Sua conta está pronta para explorar a Lina.</p>
    <div className="profile-choice" role="group" aria-label="Entrar na conta demonstrativa">
      <Button variant="login-option" disabled={busy} onClick={() => onContinue(profileId)}>Entrar como {name}</Button>
      {profileId !== "guardian" && onCreate && <Button variant="login-option create-option" disabled={busy} onClick={onCreate}>Criar minha carteira</Button>}
    </div>
  </>;
}

/** First step for a new person: a name, then the device creates the passkey that protects the wallet. */
export function CreateWallet({ busy, error, name, onNameChange, onBack, onCreate }) {
  const valid = /^\p{L}[\p{L} '.-]{1,23}$/u.test(name.trim());
  return <form className="create-wallet" onSubmit={event => { event.preventDefault(); if (valid && !busy) onCreate(name.trim()); }}>
    <header className="brand"><span className="lina-mark" aria-hidden="true"><i /></span> Lina</header>
    <h1>Vamos criar sua carteira</h1>
    <p>Como podemos te chamar? Depois, o celular vai pedir sua digital, rosto ou PIN para criar a chave da carteira. Não existem senhas nem doze palavras.</p>
    <label htmlFor="wallet-name">Seu nome</label>
    <input id="wallet-name" name="name" autoComplete="given-name" autoFocus maxLength={24} value={name} disabled={busy}
      onChange={event => onNameChange(event.target.value)} placeholder="Ex.: Ana" />
    {error && <p role="alert" className="create-error">{error}</p>}
    <Button variant="login-option create-submit" type="submit" disabled={busy || !valid}>Criar carteira e chave</Button>
    <Button variant="login-option create-option" disabled={busy} onClick={onBack}>Voltar</Button>
  </form>;
}

export function WalletLoading({ profileId }) {
  return <div className="wallet-skeleton" role="status" aria-label="Carregando carteira" aria-busy="true">
    <div className="wallet-skeleton-heading"><h1>Olá, {profileId === "guardian" ? "pessoa de confiança" : "Luiza"}</h1></div>
    <section className="wallet-skeleton-balance">
      <span>Saldo de cotas</span>
      <div className="skeleton skeleton-amount" />
    </section>
    <div className="wallet-skeleton-limit"><span>Limite diário:</span><span className="skeleton skeleton-limit-value" /></div>
    <section className="wallet-skeleton-empty">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-copy" />
      <div className="skeleton skeleton-copy short" />
    </section>
    <div className="skeleton wallet-skeleton-action" />
  </div>;
}

export function ActionLoading({ title, detail }) {
  return <section className="action-loading" role="status" aria-live="polite" aria-busy="true">
    <span className="action-loading-spinner" aria-hidden="true" />
    <h1>{title}</h1>
    <p>{detail}</p>
  </section>;
}

export function Wallet({ wallet, busy, onInvest, onOpenOrder, onReviewRedeem, onReviewTransfer, onOpenRedemption, onStartRecovery, onApproveRecovery, onCancelRecovery, onCompleteRecovery, onSignOut, voice }) {
  const { balance, orders, redemptions, transfers = [], profile, dailyLimit, recovery } = wallet;
  const isSepolia = wallet.chainMode === "sepolia";
  const canUseDemoActions = wallet.chainMode === "simulation" || isSepolia;
  const otherName = profile?.id === "guardian" ? "Luiza Moya" : "Pessoa de confiança";
  const withState = (...states) => orders.filter(order => states.includes(order.state));
  const registered = withState(ORDER_STATE.REGISTERED);
  const inProgress = withState(ORDER_STATE.WAITING_PIX, ORDER_STATE.PIX_RECEIVED);

  return <>
    <h1 className="wallet-greeting">Olá, {profile?.id === "guardian" ? "pessoa de confiança" : (profile?.displayName ?? "Luiza").split(" ")[0]}</h1>
    <section className="balance"><span>Saldo de cotas</span><strong>{sharesLabel(balance)}</strong></section>
    {canUseDemoActions && <section className="daily-limit"><span>Limite diário: {sharesLabel(dailyLimit?.remaining ?? 5)} · renova à meia-noite de Brasília</span></section>}
    {isSepolia && <section className="card notice wallet-info" aria-label="O que é real nesta demonstração"><strong>Suas cotas ficam na Sepolia</strong><p>Compra, transferência e resgate são registrados na rede de teste; o Pix é simulado.{wallet.chainAddress && <> <a href={`https://sepolia.etherscan.io/address/${wallet.chainAddress}`} target="_blank" rel="noreferrer">Ver carteira on-chain</a></>}</p></section>}
    {wallet.chainMode === "invalid" && <section className="card notice"><strong>Rede indisponível</strong><p>Corrija a configuração para comprar, resgatar, transferir ou recuperar a conta.</p></section>}
    {balance > 0 && <section className="wallet-content">
      <h2>Seus investimentos</h2>
      <div className="card holding">
        <h3>Cotas Tesouro EUA</h3>
        <Detail label="Valor de referência na compra">{purchaseValue(balance)}</Detail>
        <Detail label="Valor atual estimado">{redemptionValue(balance)}</Detail>
        <Button variant="secondary" voiceAction="transfer" disabled={busy || !dailyLimit?.remaining || !canUseDemoActions} onClick={onReviewTransfer}>Transferir cotas para {otherName}</Button>
        <Button variant="secondary" voiceAction="redeem" disabled={busy || !dailyLimit?.remaining || !canUseDemoActions} onClick={onReviewRedeem}>Resgatar cotas</Button>
      </div>
    </section>}
    {balance === 0 && registered.length === 0 && inProgress.length === 0 && <section className="wallet-content empty">
      <h2>Você ainda não tem cotas</h2><p>Compre cotas do Tesouro dos EUA para começar.</p>
    </section>}
    {inProgress.map(order => <section key={order.id} className={`card pending ${order.state === ORDER_STATE.PIX_RECEIVED ? "mint" : "amber"}`}>
      <h3>Compra em andamento</h3><strong>{sharesLabel(order.quantity)} · {purchaseValue(order.quantity)}</strong>
      <p>{ORDER_STATUS_LABEL[order.state]}</p>
      <Button variant="secondary" voiceAction="pending" disabled={busy} onClick={() => onOpenOrder(order)}>Acompanhar pedido</Button>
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
    <footer><Button voiceAction="buy" disabled={busy || wallet.chainMode === "invalid" || (profile?.id === "guardian" && isSepolia)} onClick={onInvest}>{profile?.id === "guardian" && isSepolia ? "Compra disponível no perfil de Luiza" : wallet.chainMode === "invalid" ? "Compra indisponível" : "Investir"}</Button></footer>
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
  if (recovery.state === "waiting_guardian") return <p>Aguardando aprovação de {recovery.deviceLabel}. Este aparelho mantém o acesso.</p>;
  if (recovery.state === "waiting_delay") {
    return <RecoveryDelay recovery={recovery} busy={busy} onCancel={onCancel} onComplete={onComplete} />;
  }
  return <p>Recuperação {recovery.state === "completed" ? "concluída" : recovery.state === "cancelled" ? "cancelada" : "expirada"}. Nenhuma passkey real foi alterada.</p>;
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
  return <><p>Aprovada para {recovery.deviceLabel}. Carteira e cotas serão preservadas.</p>
      <Detail label="Disponível para concluir">{ready ? "Agora" : `em ${timeLeft}`}</Detail>
      {ready ? <Button disabled={busy} onClick={onComplete}>Concluir recuperação simulada</Button> : <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancelar recuperação</Button>}
    </>;
}

export function Offer({ quantity, chainMode = "simulation", busy, onQuantityChange, onCreateOrder }) {
  return <>
    <h1>Cotas Tesouro EUA</h1><p className="intro">Cada cota representa uma parte de uma carteira de títulos dos EUA.</p>
    <section className="card mint quantity"><h3>Quantidade de cotas</h3><p>{purchaseValue(1)} por cota nesta cotação</p>
      <div className="stepper">
        <Button aria-label="Diminuir quantidade" disabled={quantity <= MIN_QUANTITY} onClick={() => onQuantityChange(quantity - 1)}>−</Button>
        <strong>{quantity}</strong>
        <Button aria-label="Aumentar quantidade" disabled={quantity >= MAX_QUANTITY} onClick={() => onQuantityChange(quantity + 1)}>+</Button>
      </div>
    </section>
    <details className="quote-details" open><summary>Detalhes da cotação</summary>
      <Detail label="Câmbio">US$ 1 = {formatBrl(USD_BRL_RATE)}</Detail>
      <Detail label="Preço por cota">{formatUsd(SHARE_PRICE_USD)}</Detail>
      <Detail label="Taxas">{formatBrl(0)}</Detail>
    </details>
    {chainMode === "invalid" && <section className="card notice"><strong>Compra indisponível</strong><p>Corrija a configuração da rede para gerar um Pix.</p></section>}
    <footer>
      <div className="purchase-total">Total a pagar<strong>{purchaseValue(quantity)}</strong></div>
      <Button voiceAction="generate-pix" disabled={busy || chainMode === "invalid"} onClick={onCreateOrder}>Gerar Pix de {purchaseValue(quantity)}</Button>
    </footer>
  </>;
}

/** QR plus "copia e cola" for the demo Pix. The code is built to be unpayable (see lib/pix.mjs). */
function PixCode({ code, value }) {
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    QRCode.toString(code, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#103d35", light: "#ffffff" } })
      .then(markup => { if (active) setSvg(markup); })
      .catch(() => { if (active) setSvg(""); });
    return () => { active = false; };
  }, [code]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const area = document.createElement("textarea");
      area.value = code;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return <section className="card pix-code" aria-label="Código Pix de demonstração">
    <div className="pix-qr" role="img" aria-label={`QR Code do Pix de ${value}`} dangerouslySetInnerHTML={{ __html: svg }} />
    <strong className="pix-value">{value}</strong>
    <p className="pix-steps">Pelo celular: abra o app do banco, escolha Pix e depois Pix copia e cola.</p>
    <Button variant="secondary" onClick={copy}><span aria-live="polite">{copied ? "Código copiado ✓" : "Copiar código Pix"}</span></Button>
  </section>;
}

export function Pix({ order, orderCode, busy, onViewWallet, onPay }) {
  return <>
    <h1>Pague {purchaseValue(order.quantity)} com Pix</h1>
    {order.pixCode && <PixCode code={order.pixCode} value={purchaseValue(order.quantity)} />}
    <Detail label="Pedido">{orderCode}</Detail>
    <Detail label="Situação">Aguardando pagamento</Detail>
    <footer>
      <Button voiceAction="confirm-pix" disabled={busy} onClick={onPay}>Confirmar Pix de demonstração</Button>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ver pedido na carteira</Button>
    </footer>
  </>;
}

export function Processing({ order, chainMode = "simulation", busy, onViewWallet, onCheckRegistration }) {
  return <>
    <h1>Pix recebido</h1><p className="intro">{chainMode === "invalid" ? "Pedido salvo. O registro volta quando a rede estiver disponível." : "Consulte o registro para continuar este pedido."}</p>
    <section className="card order-status" role="status" aria-live="polite">
      <div><strong>Pagamento</strong><span>Confirmado</span></div>
      <div><strong>Registro das cotas</strong><span>{chainMode === "invalid" ? "Indisponível" : "Aguardando consulta"}</span></div>
    </section>
    {chainMode !== "invalid" && <p>Se falhar, tente de novo. O pedido será retomado sem novo Pix.</p>}
    <footer>
      <Button voiceAction="register-shares" disabled={busy || chainMode === "invalid"} onClick={onCheckRegistration}>Consultar registro</Button>
      <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Ver carteira</Button>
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
    {transactionUrl && <p className="chain-receipt">Compra registrada na Sepolia. <a href={transactionUrl} target="_blank" rel="noreferrer">Ver transação</a></p>}
    <footer><Button disabled={busy} onClick={onViewWallet}>Ver minhas cotas</Button></footer>
  </>;
}

export function Redeem({ balance, quantity, dailyLimit, pixDestination, chainMode = "simulation", busy, onQuantityChange, onAuthorize }) {
  return <>
    <h1>Revise seu resgate</h1><p className="intro">Confira cotas, valor estimado e destino Pix.</p>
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
    {dailyLimit?.remaining === 0 && <p className="limit-exhausted">Limite diário atingido; renova à meia-noite.</p>}
    <Detail label="Prazo">Até 1 dia útil</Detail>
    <section className="card mint notice"><strong>Estimativa variável</strong><p>Câmbio e preço da cota podem mudar até o resgate.</p></section>
    {chainMode === "sepolia" && <section className="card notice"><strong>Pix simulado, cotas queimadas de verdade</strong><p>O Pix não será enviado. As cotas resgatadas são queimadas na Sepolia e o comprovante traz a transação.</p></section>}
    {chainMode === "invalid" && <section className="card notice"><strong>Resgate indisponível</strong><p>Corrija a configuração da rede para continuar.</p></section>}
    {chainMode === "simulation" && <p className="simulation-label">Demonstração: Pix não enviado.</p>}
    <footer><Button voiceAction="authorize-redemption" disabled={busy || chainMode === "invalid" || quantity < MIN_QUANTITY || quantity > balance || quantity > (dailyLimit?.remaining ?? 5)} onClick={onAuthorize}>Confirmar resgate de {sharesLabel(quantity)}</Button></footer>
  </>;
}

export function Transfer({ balance, quantity, receiver, dailyLimit, chainMode = "simulation", busy, onQuantityChange, onAuthorize }) {
  const remaining = Math.max(0, (dailyLimit?.remaining ?? 5) - quantity);
  return <>
    <h1>Revise a transferência</h1><p className="intro">Confira a quantidade e o destino antes de autorizar.</p>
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
    {chainMode !== "invalid" && <section className="card mint notice"><strong>{chainMode === "sepolia" ? "Transferência na Sepolia" : "Transferência simulada"}</strong><p>{chainMode === "sepolia" ? "As cotas vão para a carteira on-chain de destino e o comprovante traz a transação. O contrato aplica o limite diário." : "A carteira de destino atualiza na hora. Nenhum ativo real é movimentado."}</p></section>}
    {chainMode === "invalid" && <section className="card notice"><strong>Transferência indisponível</strong><p>Corrija a configuração da rede para continuar.</p></section>}
    <footer><Button voiceAction="authorize-transfer" disabled={busy || chainMode === "invalid" || quantity < MIN_QUANTITY || quantity > balance || quantity > (dailyLimit?.remaining ?? 5)} onClick={onAuthorize}>Transferir {sharesLabel(quantity)}</Button></footer>
  </>;
}

export function Transferred({ quantity, receiver, chainMode = "simulation", txHash, busy, onViewWallet }) {
  const destination = receiver === "Pessoa de confiança" ? "a pessoa de confiança" : receiver;
  return <><h1>Transferência concluída</h1><p className="intro" role="status" aria-live="polite">{sharesLabel(quantity)} transferidas para a carteira de {destination}.</p>
    <Detail label="Situação">{chainMode === "sepolia" ? "Registrada na Sepolia" : "Registrada na demonstração"}</Detail>
    {chainMode === "sepolia" && txHash && <p className="chain-receipt">Transferência registrada na Sepolia. <a href={`https://sepolia.etherscan.io/tx/${txHash}`} target="_blank" rel="noreferrer">Ver transação</a></p>}
    <footer><Button disabled={busy} onClick={onViewWallet}>Voltar à carteira</Button></footer></>;
}

const SAGA_COPY = Object.freeze({
  locked: ["Cotas reservadas", "Pedido aguardando conferência."],
  verified: ["Pedido conferido", "Quantidade, valor e destino validados."],
  burning: ["Queimando cotas", "Registrando a queima na Sepolia. Consulte novamente para continuar o mesmo pedido."],
  pix_credited: ["Pagamento registrado", "Pix registrado; cotas aguardam finalização."],
  finalized: ["Resgate concluído", "Cotas finalizadas; pagamento simulado registrado."],
  cancelled: ["Resgate cancelado", "Cotas devolvidas antes da liberação do Pix."],
  failed: ["Resgate não concluído", "Falha na operação; cotas devolvidas."],
});

export function RedemptionProgress({ redemption, chainMode = "simulation", busy, onAdvance, onCancel, onViewWallet }) {
  const [title, description] = SAGA_COPY[redemption.state] || ["Resgate em andamento", "Consulte novamente para continuar o mesmo pedido."];
  const stages = [
    { label: ["cancelled", "failed"].includes(redemption.state) ? "Cotas devolvidas" : "Cotas reservadas", done: true, current: false },
    { label: "Pedido conferido", done: ["verified", "pix_credited", "finalized"].includes(redemption.state), current: redemption.state === "locked" },
    { label: "Pagamento Pix", done: ["pix_credited", "finalized"].includes(redemption.state), current: ["verified", "burning"].includes(redemption.state) },
    { label: "Cotas finalizadas", done: redemption.state === "finalized", current: redemption.state === "pix_credited" },
  ];
  const burnsOnChain = chainMode === "sepolia";
  const next = { locked: "Conferir pedido", verified: burnsOnChain ? "Queimar cotas e liberar Pix simulado" : "Liberar Pix simulado", burning: "Continuar queima das cotas", pix_credited: "Finalizar cotas" }[redemption.state];
  const burnUrl = redemption.burnTxHash ? `https://sepolia.etherscan.io/tx/${redemption.burnTxHash}` : null;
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
      ? <p className="simulation-label">Pix simulado e não enviado. As cotas são queimadas na Sepolia.{burnUrl && <> <a href={burnUrl} target="_blank" rel="noreferrer">Ver queima na Sepolia</a></>}</p>
      : <p className="simulation-label">Etapas simuladas.</p>}
    {next && chainMode === "invalid" && <section className="card notice"><strong>Resgate indisponível</strong><p>Corrija a configuração da rede para continuar.</p></section>}
    <footer>
      {next && <Button voiceAction="continue-redemption" disabled={busy || chainMode === "invalid"} onClick={onAdvance}>{next}</Button>}
      {next && <Button variant="secondary" disabled={busy} onClick={onViewWallet}>Continuar depois</Button>}
      {cancellable && chainMode !== "invalid" && <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancelar e devolver</Button>}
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
        <p>Perfil de teste. Nenhuma senha ou biometria é verificada.</p>
        {error && <p role="alert">{error}</p>}
        <div className="sheet-actions">
          <Button variant="sheet-cancel" autoFocus disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button variant="sheet-confirm" disabled={busy} onClick={onConfirm}>Entrar</Button>
        </div>
      </section>
    </div>
  );
}
