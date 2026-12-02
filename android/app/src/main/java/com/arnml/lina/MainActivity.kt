package com.arnml.lina

import android.os.Bundle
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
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
                .setSubtitle("Continue com a carteira da Luiza")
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
                    error = failure.message ?: OFFLINE_MESSAGE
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
        redeemQuantity = wallet.balance
        redemptionId = UUID.randomUUID().toString()
        view = Screen.REDEEM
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
        view = Screen.WELCOME
        error = ""
    }

    // ---- UI ----------------------------------------------------------------

    @Composable
    private fun Action(label: String, style: ActionStyle = ActionStyle.Primary, onClick: () -> Unit) =
        ActionButton(label, enabled = !busy, style = style, onClick = onClick)

    @Composable
    private fun App() {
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
                Spacer(Modifier.height(28.dp))
                when (view) {
                    Screen.WALLET -> WalletScreen()
                    Screen.OFFER -> OfferScreen()
                    Screen.PIX -> order?.let { PixScreen(it) }
                    Screen.PROCESSING -> order?.let { ProcessingScreen(it) }
                    Screen.RECEIPT -> order?.let { ReceiptScreen(it) }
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

    private fun screenTitle(order: Order?) = when (view) {
        Screen.WALLET -> "Minha carteira"
        Screen.OFFER -> "Compra"
        Screen.PIX -> "Pagamento"
        Screen.PROCESSING -> "Pedido ${order?.code.orEmpty()}"
        Screen.RECEIPT -> "Compra concluída"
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
        Text("Acompanhe suas cotas e resgates.", color = Mint, fontSize = 19.sp)
        Spacer(Modifier.height(32.dp))
        when (screen) {
            Screen.WELCOME -> Action("Continuar como Luiza Moya", ActionStyle.Light) { view = Screen.IDENTITY }
            Screen.IDENTITY -> {
                Text("Confirme sua identidade", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                Text("Entre com o perfil de demonstração da Luiza Moya.", color = Mint)
                Spacer(Modifier.height(16.dp))
                Action("Confirmar", ActionStyle.Light) { request("signIn", Screen.WALLET) }
            }
            Screen.UNLOCK -> Action("Desbloquear com o telefone", ActionStyle.Light) { unlock() }
            else -> Unit
        }
    }

    @Composable
    private fun WalletScreen() {
        val registered = wallet.registered
        val inProgress = wallet.inProgress
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Heading("Olá, Luiza")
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
        Spacer(Modifier.height(24.dp))
        Column(Modifier.fillMaxWidth().background(Green, RoundedCornerShape(18.dp)).padding(20.dp)) {
            Text("Saldo de cotas", color = Mint)
            Text(shares(wallet.balance), color = Color.White, fontSize = 38.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(32.dp))
        if (wallet.balance > 0) {
            Subheading("Seus investimentos")
            Spacer(Modifier.height(12.dp))
            Card {
                Subheading("Cotas Tesouro EUA")
                Detail("Valor investido", purchaseValue(wallet.balance))
                Detail("Valor atual estimado", redemptionValue(wallet.balance))
                Action("Resgatar cotas", ActionStyle.Outline) { reviewRedeem() }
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
                Action("Ver resgate · ${shares(item.quantity)}", ActionStyle.Outline) { openRedemption(item) }
            }
        }
        Spacer(Modifier.height(36.dp))
        Action("Investir") { startPurchase() }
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
        Card(tinted = true) { Subheading("Pix Copia e Cola"); Text("000201…6304") }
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
        Heading("Você recebeu ${shares(order.quantity)}")
        Spacer(Modifier.height(24.dp))
        Detail("Pedido", order.code)
        Detail("Você pagou", purchaseValue(order.quantity))
        Detail("Investimento", "Cotas Tesouro EUA")
        Spacer(Modifier.height(30.dp))
        Action("Ver minhas cotas") { view = Screen.WALLET }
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
                QuantityButton("+", "Aumentar quantidade", redeemQuantity < wallet.balance) { changeRedeemQuantity(redeemQuantity + 1) }
            }
        }
        Spacer(Modifier.height(20.dp))
        Detail("Você resgata", shares(redeemQuantity))
        Detail("Valor estimado", redemptionValue(redeemQuantity))
        Detail("Destino do Pix", "Luiza Moya ••42")
        Detail("Prazo", "Até 1 dia útil")
        Card(tinted = true) {
            Subheading("O valor em reais pode mudar")
            Text("A estimativa depende do câmbio e do valor da cota no momento do resgate.", color = Muted)
        }
        Spacer(Modifier.height(30.dp))
        Action("Autorizar resgate simulado") {
            request("redeem", Screen.REDEEMED, JSONObject().put("redemptionId", redemptionId).put("quantity", redeemQuantity))
        }
    }

    @Composable
    private fun RedeemedScreen(redemption: Redemption) {
        Heading("Resgate concluído")
        Intro("O resgate simulado de ${shares(redemption.quantity)} foi registrado.")
        Detail("Valor estimado", redemptionValue(redemption.quantity))
        Action("Voltar à carteira") { view = Screen.WALLET }
    }
}
