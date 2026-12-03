package com.arnml.lina

import android.os.Bundle
import android.os.SystemClock
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.LocalView
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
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
        WindowCompat.enableEdgeToEdge(window)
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
        if (action == "signIn") view = Screen.LOADING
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
                    if (action == "signIn") view = Screen.IDENTITY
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
        redeemQuantity = minOf(wallet.balance, wallet.dailyLimit.remaining).coerceAtLeast(Pricing.MIN_QUANTITY)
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
        BackHandler(enabled = view !in setOf(Screen.WELCOME, Screen.WALLET)) {
            when (view) {
                Screen.IDENTITY -> view = Screen.WELCOME
                Screen.UNLOCK -> view = Screen.WELCOME
                else -> view = Screen.WALLET
            }
        }
        val welcome = view in WELCOME_SCREENS
        val localView = LocalView.current
        SideEffect {
            WindowCompat.getInsetsController(window, localView).apply {
                isAppearanceLightStatusBars = !welcome
                isAppearanceLightNavigationBars = !welcome
            }
        }
        val order = wallet.orders.find { it.id == orderId }
        val redemption = wallet.redemptions.find { it.id == redemptionId }
        Column(
            modifier = Modifier.fillMaxSize().background(if (welcome) Dark else Paper)
                .statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 20.dp)
        ) {
            Crossfade(
                targetState = welcome,
                modifier = Modifier.fillMaxWidth(),
                animationSpec = tween(180),
                label = "welcomeWalletTransition",
            ) { showingWelcome ->
              if (showingWelcome) {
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
                if (error.isNotEmpty()) Text(error, color = ErrorRed)
                if (busy) Text("Aguarde…", color = Mint)
              } else {
                Crossfade(
                    targetState = view,
                    modifier = Modifier.fillMaxWidth(),
                    animationSpec = tween(180),
                    label = "screenTransition",
                ) { screen ->
                  Column(Modifier.fillMaxWidth()) {
                    Text(screenTitle(order, screen), color = Green, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(16.dp))
                    if (error.isNotEmpty()) Text(error, color = ErrorRed)
                    if (busy && screen != Screen.LOADING) Text("Aguarde…", color = Muted)
                    when (screen) {
                        Screen.LOADING -> WalletLoadingScreen(welcomeProfile)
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
                    GuideTip(screen)
                  }
                }
              }
            }
        }
    }

    @Composable
    private fun GuideTip(screen: Screen) {
        val tip = when (screen) {
            Screen.WALLET -> when (wallet.chainMode) {
                "sepolia" -> "A compra da Luiza tem registro verificável na Sepolia. Resgates e transferências são simulados e mudam apenas o saldo disponível da demonstração."
                "invalid" -> "As ações estão indisponíveis enquanto a configuração da rede é corrigida."
                else -> "O saldo só muda depois que a compra é registrada. Resgates e transferências usam o limite diário."
            }
            Screen.OFFER -> "Escolha a quantidade. O Pix é fictício e nenhuma cota entra no saldo antes do registro."
            Screen.PIX -> "Sem confirmar o Pix, o pedido continua aguardando e nenhuma cota é emitida."
            Screen.PROCESSING -> "Se a rede demorar, consulte este mesmo pedido. Não gere outro Pix."
            Screen.RECEIPT -> "O recibo mostra o que foi registrado e permite conferir a transação na Sepolia."
            Screen.TRANSFER -> if (wallet.chainMode == "sepolia") "Confira a quantidade, a pessoa e o limite. A transferência muda apenas o saldo da demonstração." else "Confira a quantidade, a pessoa e o limite. Esta transferência é simulada."
            Screen.TRANSFERRED -> if (wallet.profile.id == "luiza") "A pessoa de confiança recebe as cotas sem precisar aceitar o envio." else "Luiza Moya recebe as cotas sem precisar aceitar o envio."
            Screen.REDEEM -> if (wallet.chainMode == "sepolia") "Confira quantidade, valor e destino. O Pix e a baixa das cotas são simulados." else "Confira quantidade, valor estimado, destino Pix e limite antes de confirmar."
            Screen.REDEEMED -> if (wallet.chainMode == "sepolia") "Cada etapa atualiza o mesmo pedido simulado; os tokens Sepolia continuam iguais." else "Cada etapa atualiza o mesmo pedido de resgate simulado."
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

    @Composable
    private fun WalletLoadingScreen(profileId: String) {
        val shimmer = rememberInfiniteTransition(label = "walletSkeletonShimmer")
        val phase by shimmer.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(1450, easing = FastOutSlowInEasing)),
            label = "walletSkeletonPhase",
        )
        val placeholder = Brush.linearGradient(
            colors = listOf(CardBorder, Color(0xFFF0F5F2), CardBorder),
            start = Offset(-420f + phase * 840f, 0f),
            end = Offset(-220f + phase * 840f, 0f),
        )
        val balancePlaceholder = Brush.linearGradient(
            colors = listOf(Color(0xFF286253), Color(0xFF3E7465), Color(0xFF286253)),
            start = Offset(-420f + phase * 840f, 0f),
            end = Offset(-220f + phase * 840f, 0f),
        )
        val actionPlaceholder = Brush.linearGradient(
            colors = listOf(Green, Color(0xFF286253), Green),
            start = Offset(-420f + phase * 840f, 0f),
            end = Offset(-220f + phase * 840f, 0f),
        )
        Column(Modifier.fillMaxWidth().semantics { contentDescription = "Carregando carteira" }) {
            Heading(if (profileId == "guardian") "Olá, pessoa de confiança" else "Olá, Luiza")
            Spacer(Modifier.height(24.dp))
            Column(Modifier.fillMaxWidth().height(132.dp).background(Green, RoundedCornerShape(18.dp)).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Saldo de cotas", color = Mint)
                Box(Modifier.fillMaxWidth(.46f).height(40.dp).background(balancePlaceholder, RoundedCornerShape(8.dp)))
            }
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth().height(32.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                Text("Limite diário:", color = Muted)
                Box(Modifier.fillMaxWidth(.3f).height(14.dp).background(placeholder, RoundedCornerShape(7.dp)))
            }
            Spacer(Modifier.height(10.dp))
            Column(Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(14.dp)).border(1.dp, CardBorder, RoundedCornerShape(14.dp)).padding(horizontal = 16.dp, vertical = 17.dp), verticalArrangement = Arrangement.spacedBy(13.dp)) {
                Box(Modifier.fillMaxWidth(.72f).height(22.dp).background(placeholder, RoundedCornerShape(8.dp)))
                Box(Modifier.fillMaxWidth().height(14.dp).background(placeholder, RoundedCornerShape(7.dp)))
                Box(Modifier.fillMaxWidth(.67f).height(14.dp).background(placeholder, RoundedCornerShape(7.dp)))
            }
            Spacer(Modifier.height(28.dp))
            Box(Modifier.fillMaxWidth().height(52.dp).background(actionPlaceholder, RoundedCornerShape(14.dp)))
        }
    }

    private fun screenTitle(order: Order?, screen: Screen = view) = when (screen) {
        Screen.LOADING -> "Minha carteira"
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
        if (screen == Screen.WELCOME) {
            val waveFrames = listOf(R.drawable.lina_wave_01, R.drawable.lina_wave_02, R.drawable.lina_wave_03, R.drawable.lina_wave_02)
            var waveFrame by remember { mutableIntStateOf(0) }
            LaunchedEffect(screen) {
                while (true) {
                    delay(420)
                    waveFrame = (waveFrame + 1) % waveFrames.size
                }
            }
            val floatOffset = remember { Animatable(0f) }
            LaunchedEffect(floatOffset) {
                while (true) {
                    floatOffset.animateTo(
                        targetValue = -4f,
                        animationSpec = tween(1600, easing = FastOutSlowInEasing),
                    )
                    floatOffset.animateTo(
                        targetValue = 0f,
                        animationSpec = tween(1600, easing = FastOutSlowInEasing),
                    )
                }
            }
            Spacer(Modifier.height(22.dp))
            Box(Modifier.fillMaxWidth().height(270.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.size(200.dp).background(CircleGreen, RoundedCornerShape(120.dp)))
                val frame = waveFrames[waveFrame]
                Image(painterResource(frame), null, Modifier.width(180.dp).height(264.dp).offset(y = floatOffset.value.dp))
            }
            Spacer(Modifier.height(30.dp))
        }
        val title = when (screen) {
            Screen.WELCOME -> if (welcomeProfile == "guardian") "Olá" else "Bem-vinda, Luiza"
            Screen.IDENTITY -> if (welcomeProfile == "luiza") "Entrar como Luiza Moya" else "Entrar como pessoa de confiança"
            Screen.UNLOCK -> "Desbloqueie a Lina"
            else -> ""
        }
        Text(
            title,
            color = Color.White,
            fontSize = if (screen == Screen.WELCOME) 34.sp else 30.sp,
            lineHeight = if (screen == Screen.WELCOME) 42.sp else 38.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.height(8.dp))
        Text(
            when (screen) {
                Screen.WELCOME -> "Sua conta está pronta para explorar a Lina."
                Screen.IDENTITY -> "Perfil de teste. Nenhuma senha ou biometria é verificada."
                Screen.UNLOCK -> "Use a digital ou a senha do aparelho para abrir a sessão salva."
                else -> ""
            },
            color = Mint,
            fontSize = 16.sp,
            lineHeight = 22.sp,
        )
        Spacer(Modifier.height(if (screen == Screen.WELCOME) 34.dp else 24.dp))
        when (screen) {
            Screen.WELCOME -> {
                Action(
                    "Entrar como Luiza Moya",
                    ActionStyle.Light,
                ) { welcomeProfile = "luiza"; view = Screen.IDENTITY }
                Action(
                    "Entrar como pessoa de confiança",
                    ActionStyle.Outline,
                ) { welcomeProfile = "guardian"; view = Screen.IDENTITY }
            }
            Screen.IDENTITY -> {
                Action("Entrar", ActionStyle.Light) {
                    request("signIn", Screen.WALLET, JSONObject().put("profileId", welcomeProfile))
                }
                Action("Cancelar", ActionStyle.Outline) { view = Screen.WELCOME }
            }
            Screen.UNLOCK -> {
                Action("Desbloquear com digital ou senha", ActionStyle.Light) { unlock() }
                Action("Sair e escolher perfil", ActionStyle.Outline) { signOut() }
            }
            else -> Unit
        }
    }

    @Composable
    private fun WalletScreen() {
        var showActivity by remember { mutableStateOf(false) }
        var showDemoDetails by remember { mutableStateOf(false) }
        var showRecovery by remember { mutableStateOf(false) }
        val registered = wallet.registered
        val inProgress = wallet.inProgress
        val guardian = wallet.profile.id == "guardian"
        val otherName = if (guardian) "Luiza Moya" else "Pessoa de confiança da Luiza"
        val simulationAvailable = wallet.chainMode == "simulation"
        val demoActionsAvailable = wallet.chainMode == "simulation" || wallet.chainMode == "sepolia"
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
        Action("Trocar perfil de demonstração", ActionStyle.Outline) { switchProfile() }
        Spacer(Modifier.height(24.dp))
        Column(Modifier.fillMaxWidth().background(Green, RoundedCornerShape(18.dp)).padding(20.dp)) {
            Text("Saldo de cotas", color = Mint)
            Text(shares(wallet.balance), color = Color.White, fontSize = 38.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(12.dp))
        if (demoActionsAvailable) Text("Limite desta conta hoje: ${shares(wallet.dailyLimit.remaining)} para resgates e transferências · renova à meia-noite de Brasília", color = Muted)
        if (wallet.chainMode == "sepolia") {
            Card(tinted = true) {
                Subheading("Compra na Sepolia; saídas simuladas")
                Text("A compra da Luiza tem registro verificável na rede. Resgates e transferências atualizam apenas este saldo da demonstração: os tokens na Sepolia não mudam, e o Pix de resgate não é enviado. A recuperação de conta não está disponível na Sepolia.", color = Muted)
            }
        }
        if (wallet.chainMode == "invalid") {
            TextButton(onClick = { showDemoDetails = !showDemoDetails }) {
                Text("Registro de compras indisponível")
            }
            if (showDemoDetails) Text(
                "A configuração da rede precisa ser corrigida antes de comprar, resgatar ou transferir cotas.",
                color = Muted,
            )
        }
        val canInvest = wallet.chainMode != "invalid" && (!guardian || simulationAvailable)
        Action(
            when {
                inProgress.isNotEmpty() -> "Acompanhar pedido"
                canInvest -> "Comprar cotas"
                wallet.chainMode == "sepolia" -> "Compra disponível no perfil de Luiza"
                else -> "Compra indisponível"
            },
            enabled = canInvest || inProgress.isNotEmpty(),
        ) { if (inProgress.isNotEmpty()) openOrder(inProgress.first()) else startPurchase() }
        Spacer(Modifier.height(32.dp))
        if (wallet.balance > 0) {
            Subheading("Seus investimentos")
            Spacer(Modifier.height(12.dp))
            Card {
                Subheading("Cotas Tesouro EUA")
                Detail("Valor de referência na compra", purchaseValue(wallet.balance))
                Detail("Valor atual estimado", redemptionValue(wallet.balance))
                Action("Transferir cotas para $otherName", ActionStyle.Outline,
                    enabled = wallet.dailyLimit.remaining > 0 && demoActionsAvailable) { reviewTransfer() }
                Action("Resgatar cotas", ActionStyle.Outline,
                    enabled = wallet.dailyLimit.remaining > 0 && demoActionsAvailable) { reviewRedeem() }
            }
        }
        if (wallet.balance == 0 && registered.isEmpty() && inProgress.isEmpty()) {
            Subheading("Você ainda não tem cotas")
            Text("Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.", color = Muted)
        }
        inProgress.forEach { item ->
            Spacer(Modifier.height(20.dp))
            Card(tinted = true) {
                Subheading("Compra em andamento")
                Text("${shares(item.quantity)} · ${purchaseValue(item.quantity)}")
                Text(
                    if (item.state == OrderState.WAITING_PIX) "Aguardando confirmação do Pix" else "Pix recebido. Falta registrar as cotas.",
                    color = Muted,
                )
                Action("Acompanhar pedido", ActionStyle.Outline) { openOrder(item) }
            }
        }
        val hasActivity = registered.isNotEmpty() || wallet.redemptions.isNotEmpty() || wallet.transfers.isNotEmpty()
        if (hasActivity) {
            Spacer(Modifier.height(24.dp))
            TextButton(onClick = { showActivity = !showActivity }) {
                Text(if (showActivity) "Ocultar atividade" else "Ver atividade recente")
            }
            if (showActivity) {
                if (registered.isNotEmpty()) {
                    Subheading("Compras concluídas")
                    registered.forEach { item -> Action("Ver recibo · ${shares(item.quantity)}", ActionStyle.Outline) { openOrder(item) } }
                }
                if (wallet.redemptions.isNotEmpty()) {
                    Subheading("Resgates")
                    wallet.redemptions.forEach { item -> Action("Ver resgate · ${shares(item.quantity)} · ${redemptionStatus(item.state)}", ActionStyle.Outline) { openRedemption(item) } }
                }
                if (wallet.transfers.isNotEmpty()) {
                    Subheading("Transferências")
                    wallet.transfers.forEach { item ->
                        val received = item.toIdentity == wallet.profile.id
                        Card(tinted = true) {
                            Subheading(if (received) "Recebidas de $otherName" else "Enviadas para $otherName")
                            Text("${shares(item.quantity)} · registradas na demonstração", color = Muted)
                        }
                    }
                }
            }
        }
        if (wallet.chainMode == "simulation") {
            val activeRecovery = wallet.recovery?.state == "waiting_guardian" || wallet.recovery?.state == "waiting_delay"
            if (activeRecovery) RecoveryPanel(guardian)
            else if (!guardian || wallet.recovery != null) {
                TextButton(onClick = { showRecovery = !showRecovery }) {
                    Text(if (showRecovery) "Ocultar recuperação de conta" else "Recuperação de conta")
                }
                if (showRecovery) RecoveryPanel(guardian)
            }
        } else if (!guardian || wallet.recovery != null) {
            Spacer(Modifier.height(24.dp))
            Subheading("Recuperação indisponível neste modo")
            Text("A configuração atual não permite iniciar ou continuar a recuperação da conta.", color = Muted)
        }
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
        Subheading("Detalhes da cotação")
        Detail("Câmbio da compra", "US$ 1 = ${money(Pricing.USD_BRL_RATE)}")
        Detail("Valor convertido", dollars(quantity * Pricing.SHARE_PRICE_USD))
        Detail("Taxas", money(0.0))
        if (wallet.chainMode == "invalid") {
            Card(tinted = true) {
                Subheading("Compra indisponível")
                Text("A configuração da rede precisa ser corrigida antes de gerar um Pix.", color = Muted)
            }
        }
        Spacer(Modifier.height(30.dp))
        Text("Total a pagar", color = Muted, fontSize = 16.sp)
        Text(purchaseValue(quantity), color = Green, fontSize = 30.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp))
        Action("Gerar Pix de ${purchaseValue(quantity)}", enabled = wallet.chainMode != "invalid") {
            request("create", Screen.PIX, JSONObject().put("quantity", quantity))
        }
    }

    @Composable
    private fun PixScreen(order: Order) {
        Heading("Pague ${purchaseValue(order.quantity)} com Pix")
        Intro("Demonstração: nenhum Pix real será enviado.")
        Detail("Pedido", order.code)
        Detail("Situação", "Aguardando pagamento")
        Spacer(Modifier.height(30.dp))
        Action("Confirmar Pix de demonstração") { request("pay", Screen.PROCESSING) }
        Action("Ver pedido na carteira", ActionStyle.Outline) { view = Screen.WALLET }
    }

    @Composable
    private fun ProcessingScreen(order: Order) {
        Heading("Pix recebido")
        Intro(if (wallet.chainMode == "invalid") "Recebemos ${purchaseValue(order.quantity)}. Seu pedido está salvo, mas o registro está indisponível enquanto a rede é corrigida." else "Recebemos ${purchaseValue(order.quantity)}. As cotas entram no saldo após o registro.")
        Card { Detail("Pagamento", "Confirmado"); Detail("Registro das cotas", if (wallet.chainMode == "invalid") "Indisponível" else "Aguardando consulta") }
        if (wallet.chainMode != "invalid") Intro("Toque em Consultar registro para iniciar ou retomar o pedido. Se falhar, tente novamente; não gere outro Pix.")
        Action("Consultar registro", enabled = wallet.chainMode != "invalid") { request("register", Screen.RECEIPT) }
        Action("Ir para minha carteira", ActionStyle.Outline) { view = Screen.WALLET }
    }

    @Composable
    private fun ReceiptScreen(order: Order) {
        val uriHandler = LocalUriHandler.current
        Heading("Você recebeu ${shares(order.quantity)}")
        Spacer(Modifier.height(24.dp))
        Detail("Pedido", order.code)
        Detail("Você pagou", purchaseValue(order.quantity))
        Detail("Investimento", "Cotas Tesouro EUA")
        Spacer(Modifier.height(30.dp))
        Action("Ver minhas cotas") { view = Screen.WALLET }
        order.chainTxHash?.let { hash ->
            Action("Ver registro público na Sepolia (abre no navegador)", ActionStyle.Outline) { uriHandler.openUri("https://sepolia.etherscan.io/tx/$hash") }
        }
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
            Text("Você tem ${shares(wallet.balance)} para transferir. Limite hoje: ${shares(wallet.dailyLimit.remaining)}", color = Muted)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                QuantityButton("−", "Diminuir quantidade", transferQuantity > Pricing.MIN_QUANTITY) { changeTransferQuantity(transferQuantity - 1) }
                Text("$transferQuantity", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                QuantityButton("+", "Aumentar quantidade", transferQuantity < maxQuantity) { changeTransferQuantity(transferQuantity + 1) }
            }
        }
        Spacer(Modifier.height(20.dp))
        Detail("Valor equivalente (estimado)", redemptionValue(transferQuantity))
        Detail("Carteira de destino", receiver)
        Detail("Limite restante depois", shares((wallet.dailyLimit.remaining - transferQuantity).coerceAtLeast(0)))
        Card(tinted = true) {
            Subheading("Transferência de demonstração")
            Text(
                if (wallet.chainMode == "sepolia") "As cotas chegam à carteira da outra pessoa na hora. O saldo da Lina muda, mas os tokens na Sepolia não. Limite diário: ${shares(wallet.dailyLimit.limit)}."
                else "Nenhum dinheiro sai da sua conta. As cotas chegam à carteira da outra pessoa na hora. Limite diário: ${shares(wallet.dailyLimit.limit)}.",
                color = Muted,
            )
        }
        if (wallet.chainMode == "invalid") {
            Card(tinted = true) {
                Subheading("Transferência indisponível neste modo")
                Text("A configuração da rede precisa ser corrigida antes de concluir a transferência.", color = Muted)
            }
        }
        Spacer(Modifier.height(24.dp))
        Action("Transferir ${shares(transferQuantity)}", enabled = wallet.chainMode != "invalid" && transferQuantity <= maxQuantity) {
            request(
                "transfer",
                Screen.TRANSFERRED,
                JSONObject().put("transferId", transferId).put("quantity", transferQuantity).put("toIdentity", receiverId),
            )
        }
    }

    @Composable
    private fun TransferredScreen() {
        val destination = if (wallet.profile.id == "luiza") "a pessoa de confiança" else "Luiza Moya"
        Heading("Transferência concluída")
        Intro("Enviamos ${shares(transferQuantity)} para a carteira de $destination. A pessoa não precisa aceitar.")
        Detail("Situação", "Registrada na demonstração")
        if (wallet.chainMode == "sepolia") Text("O saldo da Lina foi atualizado. Os tokens na Sepolia continuam na carteira original.", color = Muted)
        Action("Voltar à carteira") { view = Screen.WALLET }
    }

    @Composable
    private fun RedeemScreen() {
        Heading("Revise seu resgate")
        Intro("Escolha a quantidade e confira o valor estimado e a conta que vai receber.")
        Card(tinted = true) {
            Subheading("Quantidade de cotas")
            Text("Você tem ${shares(wallet.balance)} · limite hoje: ${shares(wallet.dailyLimit.remaining)}", color = Muted)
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
        Detail("Prazo", "Até 1 dia útil")
        Card(tinted = true) {
            Subheading("O valor em reais pode mudar")
            Text("A estimativa depende do câmbio e do valor da cota no momento do resgate.", color = Muted)
        }
        if (wallet.chainMode == "sepolia") {
            Card(tinted = true) {
                Subheading("Resgate simulado")
                Text("O Pix não será enviado de verdade e os tokens na Sepolia não serão alterados.", color = Muted)
            }
        } else if (wallet.chainMode == "invalid") {
            Card(tinted = true) {
                Subheading("Resgate indisponível neste modo")
                Text("A configuração da rede precisa ser corrigida antes de concluir o resgate.", color = Muted)
            }
        }
        Spacer(Modifier.height(30.dp))
        if (wallet.chainMode == "simulation") Text("Demonstração: o Pix de volta não será enviado de verdade.", color = Muted)
        Action("Confirmar resgate de ${shares(redeemQuantity)}", enabled = wallet.chainMode != "invalid" && redeemQuantity >= Pricing.MIN_QUANTITY && redeemQuantity <= wallet.balance && redeemQuantity <= wallet.dailyLimit.remaining) {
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
                else -> "O pedido está salvo e as cotas estão reservadas. Avance quando estiver pronto."
            },
        )
        if (!cancelled && !failed) {
            Detail("Valor estimado", redemptionValue(redemption.quantity))
            Detail("Destino do Pix", redemption.pixDestination)
        }
        Card(tinted = true) {
            Subheading("Etapas do resgate")
            val returned = redemption.state in setOf("cancelled", "failed")
            val stages = listOf(
                (if (returned) "Cotas devolvidas" else "Cotas reservadas") to (redemption.state in setOf("locked", "verified", "pix_credited", "finalized", "cancelled", "failed")),
                "Pedido conferido" to (redemption.state in setOf("verified", "pix_credited", "finalized")),
                "Pagamento Pix" to (redemption.state in setOf("pix_credited", "finalized")),
                "Cotas finalizadas" to (redemption.state == "finalized"),
            )
            stages.forEachIndexed { index, (label, done) ->
                val current = when (redemption.state) {
                    "locked" -> index == 1
                    "verified" -> index == 2
                    "pix_credited" -> index == 3
                    else -> false
                }
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(label, color = if (current) Green else Ink, fontWeight = if (current) FontWeight.Bold else FontWeight.Medium)
                    Text(when {
                        done -> "Concluída"
                        current -> "Agora"
                        redemption.state in setOf("cancelled", "failed") -> "Não realizada"
                        else -> "A seguir"
                    }, color = if (current) Green else Muted)
                }
            }
        }
        if (wallet.chainMode == "sepolia") {
            Text("Resgate simulado: o Pix não é enviado e os tokens na Sepolia não mudam.", color = Muted)
        } else if (wallet.chainMode == "invalid" && redemption.state in setOf("locked", "verified", "pix_credited")) {
            Card(tinted = true) {
                Subheading("Resgate indisponível")
                Text("A configuração da rede está inválida. Tente novamente mais tarde.", color = Muted)
            }
        }
        if (continueLabel != null && wallet.chainMode != "invalid") {
            Action(continueLabel) {
                request("continueRedemption", Screen.REDEEMED, JSONObject().put("redemptionId", redemption.id))
            }
        }
        if (continueLabel != null) Action("Continuar depois", ActionStyle.Outline) { view = Screen.WALLET }
        if (redemption.state in setOf("locked", "verified") && wallet.chainMode != "invalid") {
            Action("Cancelar e devolver cotas", ActionStyle.Outline) {
                request("cancelRedemption", Screen.WALLET, JSONObject().put("redemptionId", redemption.id))
            }
        }
        else Action("Voltar à carteira") { view = Screen.WALLET }
    }
}
