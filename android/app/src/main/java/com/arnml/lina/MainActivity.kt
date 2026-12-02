package com.arnml.lina

import android.os.Bundle
import android.os.SystemClock
import androidx.activity.compose.setContent
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalUriHandler
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.util.UUID
import java.time.Instant
import java.io.IOException

private val WELCOME_SCREENS = setOf(Screen.WELCOME, Screen.IDENTITY, Screen.UNLOCK)

/** Actions that operate on the order currently open. */
private val ORDER_ACTIONS = setOf("pay", "register")

private const val OFFLINE_MESSAGE = "Sem conexão. Tente novamente com o mesmo pedido."

class MainActivity : FragmentActivity() {
    private var view by mutableStateOf(Screen.WELCOME)
    private var wallet by mutableStateOf(Wallet())
    private var quantity by mutableIntStateOf(Pricing.MIN_QUANTITY)
    private var orderId by mutableStateOf<String?>(null)
    private var redeemQuantity by mutableIntStateOf(Pricing.MIN_QUANTITY)
    private var redemptionId by mutableStateOf<String?>(null)
    private var transferQuantity by mutableIntStateOf(Pricing.MIN_QUANTITY)
    private var transferId by mutableStateOf<String?>(null)
    private var welcomeProfile by mutableStateOf("luiza")
    private var guideEnabled by mutableStateOf(true)
    private var guideDismissed by mutableStateOf(false)
    private var busy by mutableStateOf(false)
    private var error by mutableStateOf("")
    private var token: String? = null
    private val tokenStore by lazy { TokenStore(this) }
    private val api by lazy { LinaApi(BuildConfig.API_URL) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val statusColor = android.graphics.Color.rgb(16, 61, 53)
        window.statusBarColor = statusColor
        window.navigationBarColor = statusColor
        guideEnabled = getPreferences(MODE_PRIVATE).getBoolean("guide_enabled", true)
        setContent { MaterialTheme { App() } }
        if (tokenStore.exists()) unlock()
    }

    // ---- Session -----------------------------------------------------------

    private fun unlock() {
        val allowed = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (BiometricManager.from(this).canAuthenticate(allowed) != BiometricManager.BIOMETRIC_SUCCESS) {
            restoreSession()
            return
        }
        view = Screen.UNLOCK
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    restoreSession()
                }

                override fun onAuthenticationError(code: Int, message: CharSequence) {
                    error = message.toString()
                }
            })
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder()
                .setTitle("Desbloquear Lina")
                .setSubtitle("Continue na sessão salva neste aparelho")
                .setAllowedAuthenticators(allowed)
                .build()
        )
    }

    private fun restoreSession() {
        try {
            token = tokenStore.load()
            request(null, Screen.WALLET)
        } catch (_: Exception) {
            tokenStore.clear()
            token = null
            view = Screen.WELCOME
        }
    }

    // ---- Server calls ------------------------------------------------------

    /** Runs [action] (or a plain wallet read when null) and shows [next] on success. */
    private fun request(action: String?, next: Screen, extra: JSONObject = JSONObject()) {
        busy = true
        error = ""
        Thread {
            try {
                val body = action?.let {
                    extra.put("action", it)
                    if (it in ORDER_ACTIONS) extra.put("orderId", orderId)
                    extra
                }
                val response = api.call(token, body)
                response.sessionToken?.let {
                    token = it
                    tokenStore.save(it)
                }
                runOnUiThread {
                    wallet = response.wallet
                    response.orderId?.let { orderId = it }
                    view = if (response.signedIn) next else Screen.WELCOME
                    busy = false
                }
            } catch (failure: Exception) {
                runOnUiThread {
                    error = if (failure is IOException) OFFLINE_MESSAGE else failure.message ?: OFFLINE_MESSAGE
                    busy = false
                }
            }
        }.start()
    }

    // ---- Navigation --------------------------------------------------------

    private fun openOrder(order: Order) {
        orderId = order.id
        quantity = order.quantity
        view = order.screen
    }

    private fun reviewRedeem() {
        redeemQuantity = minOf(wallet.balance, wallet.dailyLimit.remaining)
        redemptionId = UUID.randomUUID().toString()
        view = Screen.REDEEM
    }

    private fun reviewTransfer() {
        transferQuantity = minOf(wallet.balance, wallet.dailyLimit.remaining).coerceAtLeast(Pricing.MIN_QUANTITY)
        transferId = UUID.randomUUID().toString()
        view = Screen.TRANSFER
    }

    private fun changeTransferQuantity(value: Int) {
        transferQuantity = value
        transferId = UUID.randomUUID().toString()
    }

    private fun switchProfile() {
        val target = if (wallet.profile.id == "luiza") "guardian" else "luiza"
        request("switchProfile", Screen.WALLET, JSONObject().put("profileId", target))
    }

    private fun recoveryAction(action: String) {
        wallet.recovery?.let { request(action, Screen.WALLET, JSONObject().put("recoveryId", it.id)) }
    }

    /** A new quantity is a new authorization, so it gets a new redemption id. */
    private fun changeRedeemQuantity(value: Int) {
        redeemQuantity = value
        redemptionId = UUID.randomUUID().toString()
    }

    private fun openRedemption(redemption: Redemption) {
        redemptionId = redemption.id
        view = Screen.REDEEMED
    }

    private fun startPurchase() {
        quantity = Pricing.MIN_QUANTITY
        view = Screen.OFFER
    }

    private fun signOut() {
        tokenStore.clear()
        token = null
        wallet = Wallet()
        orderId = null
        redemptionId = null
        transferId = null
        view = Screen.WELCOME
        error = ""
    }

    // ---- UI ----------------------------------------------------------------

    @Composable
    private fun Action(label: String, style: ActionStyle = ActionStyle.Primary, enabled: Boolean = true, onClick: () -> Unit) =
        ActionButton(label, enabled = !busy && enabled, style = style, onClick = onClick)

    @Composable
    private fun App() {
        LaunchedEffect(view) { guideDismissed = false }
        val welcome = view in WELCOME_SCREENS
        val order = wallet.orders.find { it.id == orderId }
        val redemption = wallet.redemptions.find { it.id == redemptionId }
        Column(
            modifier = Modifier.fillMaxSize().background(if (welcome) Dark else Paper)
                .statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 20.dp)
        ) {
            if (welcome) {
                Crossfade(
                    targetState = view,
                    modifier = Modifier.fillMaxWidth(),
                    animationSpec = tween(140),
                    label = "welcomeTransition",
                ) { screen ->
                    Column(Modifier.fillMaxWidth()) {
                        WelcomeScreens(screen)
                    }
                }
            } else {
                Text(screenTitle(order), color = Green, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(16.dp))
                GuideTip(view)
                Spacer(Modifier.height(16.dp))
                when (view) {
                    Screen.WALLET -> WalletScreen()
                    Screen.OFFER -> OfferScreen()
                    Screen.PIX -> order?.let { PixScreen(it) }
                    Screen.PROCESSING -> order?.let { ProcessingScreen(it) }
                    Screen.RECEIPT -> order?.let { ReceiptScreen(it) }
                    Screen.TRANSFER -> TransferScreen()
                    Screen.TRANSFERRED -> TransferredScreen()
                    Screen.REDEEM -> RedeemScreen()
                    Screen.REDEEMED -> redemption?.let { RedeemedScreen(it) }
                    else -> Unit
                }
            }
            if (error.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Text(error, color = if (welcome) Mint else ErrorRed)
            }
            if (busy) Text("Aguarde…", color = if (welcome) Mint else Muted)
        }
    }

    @Composable
    private fun GuideTip(screen: Screen) {
        val tip = when (screen) {
            Screen.WALLET -> "O saldo só muda depois que a compra é registrada. No modo público, resgates e transferências são simulados."
            Screen.OFFER -> "Escolha a quantidade. O Pix é fictício e nenhuma cota entra no saldo antes do registro."
            Screen.PIX -> "Sem confirmar o Pix, o pedido continua aguardando e nenhuma cota é emitida."
            Screen.PROCESSING -> "Se a rede demorar, consulte este mesmo pedido. Não gere outro Pix."
            Screen.RECEIPT -> "O recibo mostra o que foi registrado e permite conferir a transação na Sepolia."
            Screen.TRANSFER -> "Confira a quantidade, a pessoa e o limite. Esta transferência é simulada."
            Screen.TRANSFERRED -> "A pessoa de confiança recebe as cotas sem precisar aceitar o envio."
            Screen.REDEEM -> "Confira quantidade, valor estimado, destino Pix e limite antes de confirmar."
            Screen.REDEEMED -> "Cada etapa atualiza o mesmo pedido de resgate simulado."
            else -> return
        }
        if (guideEnabled && !guideDismissed) {
            Card(tinted = true) {
                Text(tip, color = Muted, fontSize = 14.sp, lineHeight = 19.sp)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = { guideDismissed = true }) { Text("Entendi", color = Green) }
                    TextButton(onClick = {
                        guideEnabled = false
                        getPreferences(MODE_PRIVATE).edit().putBoolean("guide_enabled", false).apply()
                    }) { Text("Desligar guia", color = Green) }
                }
            }
        } else {
            TextButton(onClick = {
                guideEnabled = true
                guideDismissed = false
                getPreferences(MODE_PRIVATE).edit().putBoolean("guide_enabled", true).apply()
            }) { Text(if (guideEnabled) "Mostrar dica desta tela" else "Ativar dicas", color = Green) }
        }
    }

    private fun screenTitle(order: Order?) = when (view) {
        Screen.WALLET -> "Minha carteira"
        Screen.OFFER -> "Compra"
        Screen.PIX -> "Pagamento"
        Screen.PROCESSING -> "Pedido ${order?.code.orEmpty()}"
        Screen.RECEIPT -> "Compra concluída"
        Screen.TRANSFER -> "Transferência"
        Screen.TRANSFERRED -> "Transferência concluída"
        else -> "Resgate"
    }

    @Composable
    private fun WelcomeScreens(screen: Screen) {
        LinaBrand()
        Spacer(Modifier.height(24.dp))
        Box(Modifier.fillMaxWidth().height(330.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(284.dp).background(CircleGreen, RoundedCornerShape(150.dp)))
            Image(painterResource(R.drawable.lina_ola), null, Modifier.height(320.dp))
        }
        Spacer(Modifier.height(24.dp))
        Heading("Bem-vinda", light = true)
        Text("Escolha um dos dois perfis prontos para conhecer a demonstração.", color = Mint, fontSize = 19.sp)
        Spacer(Modifier.height(32.dp))
        when (screen) {
            Screen.WELCOME -> {
                Action(
                    if (welcomeProfile == "luiza") "Continuar como Luiza Moya" else "Continuar como pessoa de confiança",
                    ActionStyle.Light,
                ) { view = Screen.IDENTITY }
                Action(
                    if (welcomeProfile == "luiza") "Usar pessoa de confiança" else "Usar Luiza Moya",
                    ActionStyle.Outline,
                ) { welcomeProfile = if (welcomeProfile == "luiza") "guardian" else "luiza" }
            }
            Screen.IDENTITY -> {
                Text("Confirme sua identidade", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                val name = if (welcomeProfile == "luiza") "Luiza Moya" else "Pessoa de confiança da Luiza"
                Text("Entre no perfil demonstrativo de $name. A confirmação é simulada. A biometria só desbloqueia a sessão salva neste aparelho.", color = Mint)
                Spacer(Modifier.height(16.dp))
                Action("Confirmar", ActionStyle.Light) {
                    request("signIn", Screen.WALLET, JSONObject().put("profileId", welcomeProfile))
                }
            }
            Screen.UNLOCK -> Action("Desbloquear com o telefone", ActionStyle.Light) { unlock() }
            else -> Unit
        }
    }

    @Composable
    private fun WalletScreen() {
        val registered = wallet.registered
        val inProgress = wallet.inProgress
        val guardian = wallet.profile.id == "guardian"
        val otherName = if (guardian) "Luiza Moya" else "Pessoa de confiança da Luiza"
        val simulationAvailable = wallet.chainMode == "simulation"
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Heading(if (guardian) "Olá, pessoa de confiança" else "Olá, Luiza")
            PressableButton(
                onClick = { signOut() },
                enabled = !busy,
                modifier = Modifier.size(48.dp).border(1.dp, CardBorder, RoundedCornerShape(14.dp)),
                contentDescription = "Sair da conta",
            ) {
                Canvas(Modifier.size(22.dp)) {
                    val stroke = Stroke(width = 1.8.dp.toPx())
                    val door = Path().apply {
                        moveTo(size.width * .58f, size.height * .17f)
                        lineTo(size.width * .83f, size.height * .17f)
                        lineTo(size.width * .83f, size.height * .83f)
                        lineTo(size.width * .58f, size.height * .83f)
                    }
                    drawPath(door, Green, style = stroke)
                    drawLine(Green, androidx.compose.ui.geometry.Offset(size.width * .17f, size.height * .5f), androidx.compose.ui.geometry.Offset(size.width * .68f, size.height * .5f), stroke.width)
                    drawLine(Green, androidx.compose.ui.geometry.Offset(size.width * .45f, size.height * .28f), androidx.compose.ui.geometry.Offset(size.width * .68f, size.height * .5f), stroke.width)
                    drawLine(Green, androidx.compose.ui.geometry.Offset(size.width * .45f, size.height * .72f), androidx.compose.ui.geometry.Offset(size.width * .68f, size.height * .5f), stroke.width)
                }
            }
        }
        Action("Trocar conta demonstrativa para $otherName", ActionStyle.Outline) { switchProfile() }
        Spacer(Modifier.height(24.dp))
        Column(Modifier.fillMaxWidth().background(Green, RoundedCornerShape(18.dp)).padding(20.dp)) {
            Text("Saldo de cotas", color = Mint)
            Text(shares(wallet.balance), color = Color.White, fontSize = 38.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(12.dp))
        Card {
            Subheading("Limite diário de saídas")
            Text("${shares(wallet.dailyLimit.remaining)} restantes de ${wallet.dailyLimit.limit}")
            Text("Saídas simuladas · reinicia à meia-noite de Brasília", color = Muted)
        }
        if (!simulationAvailable) {
            Spacer(Modifier.height(12.dp))
            Card(tinted = true) {
                Subheading(if (wallet.chainMode == "sepolia") "Compra na testnet; demais ações simuladas" else "Registro de compras indisponível")
                Text(
                    if (wallet.chainMode == "sepolia") "A compra de Luiza registra cotas na Sepolia. Transferências, resgates e recuperação podem ser explorados aqui, mas não movimentam tokens na rede."
                    else "A configuração da rede precisa ser corrigida. Transferências e resgates continuam disponíveis como simulação.",
                    color = Muted,
                )
            }
        }
        val canInvest = wallet.chainMode != "invalid" && (!guardian || simulationAvailable)
        Action(
            if (canInvest) "Investir" else if (wallet.chainMode == "sepolia") "Compra indisponível para esta conta na Sepolia" else "Compra indisponível",
            enabled = canInvest,
        ) { startPurchase() }
        Spacer(Modifier.height(32.dp))
        if (wallet.balance > 0) {
            Subheading("Seus investimentos")
            Spacer(Modifier.height(12.dp))
            Card {
                Subheading("Cotas Tesouro EUA")
                Detail("Valor investido", purchaseValue(wallet.balance))
                Detail("Valor atual estimado", redemptionValue(wallet.balance))
                Action("Transferir cotas para $otherName", ActionStyle.Outline,
                    enabled = wallet.dailyLimit.remaining > 0) { reviewTransfer() }
                Action("Resgatar cotas", ActionStyle.Outline,
                    enabled = wallet.dailyLimit.remaining > 0) { reviewRedeem() }
            }
        }
        if (registered.isNotEmpty()) {
            Spacer(Modifier.height(24.dp))
            Subheading("Compras concluídas")
            Spacer(Modifier.height(7.dp))
            registered.forEach { item ->
                Action("Ver recibo · ${shares(item.quantity)}", ActionStyle.Outline) { openOrder(item) }
            }
        } else if (wallet.balance == 0 && inProgress.isEmpty()) {
            Subheading("Você ainda não tem cotas")
            Text("Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.", color = Muted)
        }
        inProgress.forEach { item ->
            Spacer(Modifier.height(20.dp))
            Card(tinted = true) {
                Subheading("Compra em andamento")
                Text("${shares(item.quantity)} · ${purchaseValue(item.quantity)}")
                Text(
                    if (item.state == OrderState.WAITING_PIX) "Aguardando confirmação do Pix" else "Pix recebido. Registrando cotas.",
                    color = Muted,
                )
                Action("Acompanhar pedido", ActionStyle.Outline) { openOrder(item) }
            }
        }
        if (wallet.redemptions.isNotEmpty()) {
            Spacer(Modifier.height(24.dp))
            Subheading("Resgates")
            Spacer(Modifier.height(7.dp))
            wallet.redemptions.forEach { item ->
                Action("Ver resgate · ${shares(item.quantity)} · ${redemptionStatus(item.state)}", ActionStyle.Outline) { openRedemption(item) }
            }
        }
        if (wallet.transfers.isNotEmpty()) {
            Spacer(Modifier.height(24.dp))
            Subheading("Transferências")
            Spacer(Modifier.height(7.dp))
            wallet.transfers.forEach { item ->
                val received = item.toIdentity == wallet.profile.id
                Card(tinted = true) {
                    Subheading(if (received) "Recebidas de $otherName" else "Enviadas para $otherName")
                    Text("${shares(item.quantity)} · registradas na demonstração", color = Muted)
                }
            }
        }
        RecoveryPanel(guardian)
    }

    @Composable
    private fun RecoveryPanel(guardian: Boolean) {
        val recovery = wallet.recovery
        if (guardian && recovery == null) return
        Spacer(Modifier.height(24.dp))
        Subheading(if (guardian) "Pedido de recuperação" else "Perdeu acesso ao aparelho?")
        Spacer(Modifier.height(8.dp))
        Text("Recuperação demonstrativa. Nenhuma passkey ou carteira on-chain será alterada.", color = Muted)
        when (recovery?.state) {
            null, "completed", "cancelled", "expired" -> {
                if (guardian) {
                    Text("Não há pedido de recuperação aguardando aprovação.", color = Muted)
                } else {
                    Text("A pessoa de confiança pode aprovar a recuperação simulada desta sessão.", color = Muted)
                    Action("Iniciar recuperação", ActionStyle.Outline) {
                        request("startRecovery", Screen.WALLET, JSONObject().put("deviceLabel", "Aparelho Android"))
                    }
                    if (recovery != null) {
                        Text("Recuperação ${recoveryStatus(recovery.state)}.", color = Muted)
                        Text("Etapa simulada; nenhuma passkey real foi trocada.", color = Muted)
                    }
                }
            }
            "waiting_guardian" -> {
                if (guardian) {
                    Text("Luiza pediu acesso em outro aparelho: ${recovery.deviceLabel}.", color = Muted)
                    Action("Aprovar recuperação simulada") { recoveryAction("approveRecovery") }
                } else {
                    Text("Aguardando a aprovação simulada da pessoa de confiança para ${recovery.deviceLabel}.", color = Muted)
                }
            }
            "waiting_delay" -> {
                if (guardian) {
                    Text("Recuperação aprovada na simulação. A janela de segurança está ativa; Luiza ainda pode cancelar.", color = Muted)
                } else {
                    RecoveryDelay(recovery)
                }
            }
            else -> Text("Estado da recuperação: ${recoveryStatus(recovery.state)}.", color = Muted)
        }
    }

    @Composable
    private fun RecoveryDelay(recovery: Recovery) {
        var elapsedNow by remember(recovery.executeAt) { mutableLongStateOf(SystemClock.elapsedRealtime()) }
        LaunchedEffect(recovery.executeAt) {
            while (true) {
                elapsedNow = SystemClock.elapsedRealtime()
                delay(1000)
            }
        }
        val serverNow = wallet.serverNowMs.takeIf { it > 0L }
        val receivedAt = wallet.receivedElapsedRealtimeMs.takeIf { it > 0L }
        val remaining = runCatching {
            val executeAt = recovery.executeAt?.let { Instant.parse(it).toEpochMilli() } ?: error("Missing recovery deadline")
            val serverTime = serverNow ?: error("Missing server time")
            val monotonicTime = receivedAt ?: error("Missing monotonic clock")
            val estimatedServerNow = serverTime + (elapsedNow - monotonicTime)
            ((executeAt - estimatedServerNow + 3000L) / 1000).coerceAtLeast(0)
        }.getOrNull()
        Text("A pessoa de confiança aprovou a recuperação para ${recovery.deviceLabel}.", color = Muted)
        Text(
            when {
                remaining == null -> "Não foi possível confirmar o horário. Atualize o status antes de concluir."
                remaining > 0L -> "Disponível para concluir em ${remaining / 60}:${(remaining % 60).toString().padStart(2, '0')}"
                else -> "A janela de segurança terminou."
            },
            color = Muted,
        )
        Action("Atualizar status", ActionStyle.Outline) { request(null, Screen.WALLET) }
        Action("Cancelar recuperação", ActionStyle.Outline) { recoveryAction("cancelRecovery") }
        Action("Concluir recuperação", enabled = remaining == 0L) { recoveryAction("completeRecovery") }
    }

    @Composable
    private fun OfferScreen() {
        Heading("Cotas Tesouro EUA")
        Intro("Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.")
        Card(tinted = true) {
            Subheading("Quantidade de cotas")
            Text("${purchaseValue(1)} por cota nesta cotação", color = Muted)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                QuantityButton("−", "Diminuir quantidade", quantity > Pricing.MIN_QUANTITY) { quantity-- }
                Text("$quantity", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                QuantityButton("+", "Aumentar quantidade", quantity < Pricing.MAX_QUANTITY) { quantity++ }
            }
        }
        Spacer(Modifier.height(20.dp))
        Detail("Câmbio da compra", "US$ 1 = ${money(Pricing.USD_BRL_RATE)}")
        Detail("Valor convertido", dollars(quantity * Pricing.SHARE_PRICE_USD))
        Detail("Preço em dólar", dollars(Pricing.SHARE_PRICE_USD))
        Detail("Taxas", money(0.0))
        Spacer(Modifier.height(30.dp))
        Detail("Total a pagar", purchaseValue(quantity))
        Action("Gerar Pix de ${purchaseValue(quantity)}") {
            request("create", Screen.PIX, JSONObject().put("quantity", quantity))
        }
    }

    @Composable
    private fun PixScreen(order: Order) {
        Heading("Pague ${purchaseValue(order.quantity)} com Pix")
        Intro("Este pagamento é simulado.")
        Detail("Pedido", order.code)
        Detail("Situação", "Aguardando pagamento")
        Card(tinted = true) {
            Subheading("Pagamento demonstrativo")
            Text("Nenhum Pix real será enviado. Para continuar a simulação, confirme o pagamento abaixo.", color = Muted)
        }
        Spacer(Modifier.height(30.dp))
        Action("Ver pedido na carteira", ActionStyle.Outline) { view = Screen.WALLET }
        Action("Simular pagamento") { request("pay", Screen.PROCESSING) }
    }

    @Composable
    private fun ProcessingScreen(order: Order) {
        Heading("Pix recebido")
        Intro("Recebemos ${purchaseValue(order.quantity)}. Estamos registrando ${shares(order.quantity)}.")
        Card { Detail("Pagamento", "Confirmado"); Detail("Registro das cotas", "Em andamento") }
        Intro("O recibo aparece quando o registro terminar.")
        Action("Ir para minha carteira", ActionStyle.Outline) { view = Screen.WALLET }
        Action("Consultar registro") { request("register", Screen.RECEIPT) }
    }

    @Composable
    private fun ReceiptScreen(order: Order) {
        val uriHandler = LocalUriHandler.current
        Heading("Você recebeu ${shares(order.quantity)}")
        Spacer(Modifier.height(24.dp))
        Detail("Pedido", order.code)
        Detail("Você pagou", purchaseValue(order.quantity))
        Detail("Investimento", "Cotas Tesouro EUA")
        order.chainTxHash?.let { hash ->
            Spacer(Modifier.height(12.dp))
            Action("Conferir transação na Sepolia") { uriHandler.openUri("https://sepolia.etherscan.io/tx/$hash") }
        }
        Spacer(Modifier.height(30.dp))
        Action("Ver minhas cotas") { view = Screen.WALLET }
    }

    @Composable
    private fun TransferScreen() {
        val receiverId = if (wallet.profile.id == "luiza") "guardian" else "luiza"
        val receiver = if (receiverId == "guardian") "Pessoa de confiança" else "Luiza Moya"
        val maxQuantity = minOf(wallet.balance, wallet.dailyLimit.remaining)
        Heading("Revise a transferência")
        Intro("Confira as cotas e a pessoa que vai receber antes de autorizar.")
        Card(tinted = true) {
            Subheading("Quantidade de cotas")
            Text("Você tem ${shares(wallet.balance)} para transferir", color = Muted)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                QuantityButton("−", "Diminuir quantidade", transferQuantity > Pricing.MIN_QUANTITY) { changeTransferQuantity(transferQuantity - 1) }
                Text("$transferQuantity", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                QuantityButton("+", "Aumentar quantidade", transferQuantity < maxQuantity) { changeTransferQuantity(transferQuantity + 1) }
            }
        }
        Spacer(Modifier.height(20.dp))
        Detail("Ação", "Transferir cotas")
        Detail("Valor estimado", redemptionValue(transferQuantity))
        Detail("Destino", receiver)
        Detail("Limite restante depois", shares((wallet.dailyLimit.remaining - transferQuantity).coerceAtLeast(0)))
        if (wallet.dailyLimit.remaining < wallet.balance) {
            Text("Seu limite de saídas permite transferir até ${shares(wallet.dailyLimit.remaining)} hoje.", color = Muted)
        }
        Card(tinted = true) {
            Subheading("Transferência de demonstração")
            Text("A pessoa recebe as cotas na hora. A operação usa o limite diário de ${wallet.dailyLimit.limit} cotas.", color = Muted)
        }
        Spacer(Modifier.height(24.dp))
        Action("Confirmar transferência simulada", enabled = transferQuantity <= maxQuantity) {
            request(
                "transfer",
                Screen.TRANSFERRED,
                JSONObject().put("transferId", transferId).put("quantity", transferQuantity).put("toIdentity", receiverId),
            )
        }
    }

    @Composable
    private fun TransferredScreen() {
        val receiver = if (wallet.profile.id == "luiza") "Pessoa de confiança" else "Luiza Moya"
        Heading("Transferência concluída")
        Intro("${shares(transferQuantity)} chegaram à carteira de $receiver.")
        Detail("Situação", "Registrada na demonstração")
        Action("Voltar à carteira") { view = Screen.WALLET }
    }

    @Composable
    private fun RedeemScreen() {
        Heading("Revise seu resgate")
        Intro("Escolha a quantidade e confira o valor estimado e a conta que vai receber.")
        Card(tinted = true) {
            Subheading("Quantidade de cotas")
            Text("Você tem ${shares(wallet.balance)} para resgatar", color = Muted)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                QuantityButton("−", "Diminuir quantidade", redeemQuantity > Pricing.MIN_QUANTITY) { changeRedeemQuantity(redeemQuantity - 1) }
                Text("$redeemQuantity", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                QuantityButton("+", "Aumentar quantidade", redeemQuantity < minOf(wallet.balance, wallet.dailyLimit.remaining)) { changeRedeemQuantity(redeemQuantity + 1) }
            }
        }
        Spacer(Modifier.height(20.dp))
        Detail("Você resgata", shares(redeemQuantity))
        Detail("Valor estimado", redemptionValue(redeemQuantity))
        Detail("Destino do Pix", wallet.profile.pixDestination)
        Detail("Limite restante depois", shares((wallet.dailyLimit.remaining - redeemQuantity).coerceAtLeast(0)))
        if (wallet.dailyLimit.remaining < wallet.balance) {
            Text("Seu limite de saídas permite resgatar até ${shares(wallet.dailyLimit.remaining)} hoje.", color = Muted)
        }
        Detail("Prazo", "Até 1 dia útil")
        Card(tinted = true) {
            Subheading("O valor em reais pode mudar")
            Text("A estimativa depende do câmbio e do valor da cota no momento do resgate.", color = Muted)
        }
        Spacer(Modifier.height(30.dp))
        Action("Autorizar resgate simulado", enabled = redeemQuantity <= wallet.dailyLimit.remaining) {
            request("redeem", Screen.REDEEMED, JSONObject().put("redemptionId", redemptionId).put("quantity", redeemQuantity))
        }
    }

    @Composable
    private fun RedeemedScreen(redemption: Redemption) {
        val finalized = redemption.state == "finalized"
        val cancelled = redemption.state == "cancelled"
        val failed = redemption.state == "failed"
        val continueLabel = when (redemption.state) {
            "locked" -> "Conferir pedido"
            "verified" -> "Liberar Pix simulado"
            "pix_credited" -> "Finalizar cotas"
            else -> null
        }
        Heading(when {
            finalized -> "Resgate concluído"
            cancelled -> "Resgate cancelado"
            failed -> "Resgate não concluído"
            else -> "Resgate em andamento"
        })
        Intro(
            when {
                finalized -> "O resgate simulado de ${shares(redemption.quantity)} e o pagamento foram registrados."
                cancelled -> "As cotas foram devolvidas para sua carteira."
                failed -> "A operação não foi concluída. As cotas foram devolvidas para sua carteira."
                else -> "As cotas continuam reservadas. Retome a próxima etapa sem repetir o pagamento."
            },
        )
        if (!cancelled && !failed) {
            Detail("Valor estimado", redemptionValue(redemption.quantity))
            Detail("Destino do Pix", redemption.pixDestination)
        }
        Detail("Etapa", redemptionStatus(redemption.state))
        if (wallet.chainMode != "simulation" && redemption.state in setOf("locked", "verified", "pix_credited")) {
            Card(tinted = true) {
                Subheading(if (wallet.chainMode == "sepolia") "Resgate da simulação" else "Resgate indisponível")
                Text(
                    if (wallet.chainMode == "sepolia") "Esta etapa não está habilitada na Sepolia."
                    else "A configuração da rede está inválida. Tente novamente mais tarde.",
                    color = Muted,
                )
            }
        }
        if (continueLabel != null && wallet.chainMode == "simulation") {
            Action(continueLabel) {
                request("continueRedemption", Screen.REDEEMED, JSONObject().put("redemptionId", redemption.id))
            }
        }
        if (redemption.state in setOf("locked", "verified") && wallet.chainMode == "simulation") {
            Action("Cancelar e devolver cotas", ActionStyle.Outline) {
                request("cancelRedemption", Screen.WALLET, JSONObject().put("redemptionId", redemption.id))
            }
        }
        Action("Voltar à carteira") { view = Screen.WALLET }
    }
}
