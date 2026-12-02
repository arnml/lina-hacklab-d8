package com.arnml.lina

import android.os.Bundle
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private val green = Color(0xFF174D42)
private val dark = Color(0xFF103D35)
private val mint = Color(0xFFC6E6D6)
private val paper = Color(0xFFFAFAF7)
private val ink = Color(0xFF172A29)
private val muted = Color(0xFF4D5F62)

private data class Order(val id: String, val quantity: Int, val state: String)
private data class Wallet(val balance: Int = 0, val orders: List<Order> = emptyList())

class MainActivity : FragmentActivity() {
    private var view by mutableStateOf("welcome")
    private var wallet by mutableStateOf(Wallet())
    private var quantity by mutableIntStateOf(1)
    private var orderId by mutableStateOf<String?>(null)
    private var token: String? = null
    private var busy by mutableStateOf(false)
    private var error by mutableStateOf("")
    private val prefs by lazy { getSharedPreferences("lina_session", MODE_PRIVATE) }
    private val endpoint get() = BuildConfig.API_URL.trimEnd('/') + "/api/demo"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(16, 61, 53)
        window.navigationBarColor = android.graphics.Color.rgb(16, 61, 53)
        setContent { MaterialTheme { App() } }
        if (prefs.contains("token")) unlock() else view = "welcome"
    }

    private fun unlock() {
        val allowed = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (BiometricManager.from(this).canAuthenticate(allowed) != BiometricManager.BIOMETRIC_SUCCESS) {
            restoreSession()
            return
        }
        view = "unlock"
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    restoreSession()
                }
                override fun onAuthenticationError(code: Int, message: CharSequence) {
                    error = message.toString()
                }
            })
        prompt.authenticate(BiometricPrompt.PromptInfo.Builder()
            .setTitle("Desbloquear Lina")
            .setSubtitle("Continue com a carteira da Luiza")
            .setAllowedAuthenticators(allowed)
            .build())
    }

    private fun secretKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("lina_demo", null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("lina_demo", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
        }.generateKey()
    }

    private fun saveToken(value: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val bytes = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        prefs.edit().putString("token", Base64.encodeToString(bytes, Base64.NO_WRAP)).apply()
    }

    private fun restoreSession() {
        try {
            val bytes = Base64.decode(prefs.getString("token", ""), Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
            token = String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)
            request(null, "wallet")
        } catch (_: Exception) {
            prefs.edit().remove("token").apply()
            token = null
            view = "welcome"
        }
    }

    private fun request(action: String?, next: String, extra: JSONObject = JSONObject()) {
        busy = true
        error = ""
        Thread {
            try {
                val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 12000
                    readTimeout = 12000
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("X-Lina-Client", "android")
                    token?.let { setRequestProperty("Authorization", "Bearer $it") }
                    if (action != null) {
                        requestMethod = "POST"
                        setRequestProperty("Content-Type", "application/json")
                        doOutput = true
                    }
                }
                if (action != null) {
                    extra.put("action", action)
                    if (action in listOf("pay", "register", "redeem")) extra.put("orderId", orderId)
                    connection.outputStream.use { it.write(extra.toString().toByteArray(Charsets.UTF_8)) }
                }
                val status = connection.responseCode
                val body = (if (status in 200..299) connection.inputStream else connection.errorStream)
                    .bufferedReader().use { it.readText() }
                connection.disconnect()
                val data = JSONObject(body)
                if (status !in 200..299) throw IllegalStateException(data.optString("error", "Tente novamente."))
                val session = data.optString("sessionToken")
                if (session.isNotEmpty()) {
                    token = session
                    saveToken(session)
                }
                val items = data.getJSONArray("orders")
                val orders = (0 until items.length()).map {
                    val item = items.getJSONObject(it)
                    Order(item.getString("id"), item.getInt("quantity"), item.getString("state"))
                }
                runOnUiThread {
                    wallet = Wallet(data.getInt("balance"), orders)
                    data.optString("orderId").takeIf { it.isNotEmpty() }?.let { orderId = it }
                    view = if (data.optBoolean("signedIn")) next else "welcome"
                    busy = false
                }
            } catch (failure: Exception) {
                runOnUiThread {
                    error = failure.message ?: "Sem conexão. Tente novamente com o mesmo pedido."
                    busy = false
                }
            }
        }.start()
    }

    private fun open(order: Order) {
        orderId = order.id
        quantity = order.quantity
        view = when (order.state) {
            "waiting_pix" -> "pix"
            "pix_received" -> "processing"
            "registered" -> "receipt"
            else -> "redeemed"
        }
    }

    @Composable
    private fun App() {
        val welcome = view == "welcome" || view == "identity" || view == "unlock"
        val order = wallet.orders.find { it.id == orderId }
        val code = order?.id?.take(8)?.uppercase() ?: ""
        Column(
            modifier = Modifier.fillMaxSize().background(if (welcome) dark else paper)
                .verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 20.dp)
        ) {
            if (welcome) {
                Text("▣  Lina", color = mint, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(24.dp))
                Box(Modifier.fillMaxWidth().height(330.dp), contentAlignment = Alignment.Center) {
                    Box(Modifier.size(284.dp).background(Color(0xFF1A5348), RoundedCornerShape(150.dp)))
                    Image(painterResource(R.drawable.lina_ola), null, Modifier.height(320.dp))
                }
                Spacer(Modifier.height(24.dp))
                Heading("Bem-vinda", light = true)
                Text("Acompanhe suas cotas e resgates.", color = mint, fontSize = 19.sp)
                Spacer(Modifier.height(32.dp))
                when (view) {
                    "welcome" -> Action("Continuar como Luiza Moya", light = true) { view = "identity" }
                    "identity" -> {
                        Text("Confirme sua identidade", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                        Text("Entre com o perfil de demonstração da Luiza Moya.", color = mint)
                        Spacer(Modifier.height(16.dp))
                        Action("Confirmar", light = true) { request("signIn", "wallet") }
                    }
                    "unlock" -> Action("Desbloquear com o telefone", light = true) { unlock() }
                }
            } else {
                val title = when (view) {
                    "wallet" -> "Minha carteira"
                    "offer" -> "Compra"
                    "pix" -> "Pagamento"
                    "processing" -> "Pedido $code"
                    "receipt" -> "Compra concluída"
                    else -> "Resgate"
                }
                Text(title, color = green, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(28.dp))
                when (view) {
                    "wallet" -> {
                        Heading("Olá, Luiza")
                        Spacer(Modifier.height(24.dp))
                        Column(Modifier.fillMaxWidth().background(green, RoundedCornerShape(18.dp)).padding(20.dp)) {
                            Text("Saldo de cotas", color = mint)
                            Text(shares(wallet.balance), color = Color.White, fontSize = 38.sp, fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(32.dp))
                        val registered = wallet.orders.filter { it.state == "registered" }
                        if (registered.isNotEmpty()) {
                            Subheading("Seus investimentos")
                            Spacer(Modifier.height(12.dp))
                            Card {
                                Subheading("Cotas Tesouro EUA")
                                Detail("Valor investido", money(wallet.balance * 50.0))
                                Detail("Valor atual estimado", money(wallet.balance * 48.5))
                                registered.forEach { item ->
                                    Action("Ver recibo · ${shares(item.quantity)}", outline = true) { open(item) }
                                    Spacer(Modifier.height(8.dp))
                                    Action("Resgatar ${shares(item.quantity)}", outline = true) { orderId = item.id; view = "redeem" }
                                }
                            }
                        } else if (wallet.orders.none { it.state == "waiting_pix" || it.state == "pix_received" }) {
                            Subheading("Você ainda não tem cotas")
                            Text("Conheça as cotas do Tesouro dos EUA para fazer seu primeiro investimento.", color = muted)
                        }
                        wallet.orders.filter { it.state == "waiting_pix" || it.state == "pix_received" }.forEach { item ->
                            Spacer(Modifier.height(20.dp))
                            Card(tinted = true) {
                                Subheading("Compra em andamento")
                                Text("${shares(item.quantity)} · ${money(item.quantity * 50.0)}")
                                Text(if (item.state == "waiting_pix") "Aguardando confirmação do Pix" else "Pix recebido. Registrando cotas.", color = muted)
                                Action("Acompanhar pedido", outline = true) { open(item) }
                            }
                        }
                        wallet.orders.filter { it.state == "redeemed" }.forEach { item ->
                            Spacer(Modifier.height(16.dp))
                            Action("Ver resgate · ${shares(item.quantity)}", outline = true) { open(item) }
                        }
                        Spacer(Modifier.height(36.dp))
                        Action("Investir") { quantity = 1; view = "offer" }
                    }
                    "offer" -> {
                        Heading("Cotas Tesouro EUA")
                        Intro("Cada cota representa uma parte de uma carteira de títulos do Tesouro dos Estados Unidos.")
                        Card(tinted = true) {
                            Subheading("Quantidade de cotas")
                            Text("${money(50.0)} por cota nesta cotação", color = muted)
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("−", Modifier.clickable { if (quantity > 1) quantity-- }.padding(16.dp), color = green, fontSize = 28.sp)
                                Text("$quantity", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                                Text("+", Modifier.clickable { if (quantity < 10) quantity++ }.padding(16.dp), color = green, fontSize = 28.sp)
                            }
                        }
                        Spacer(Modifier.height(20.dp))
                        Detail("Câmbio da compra", "US$ 1 = R$ 5,00")
                        Detail("Valor convertido", dollars(quantity * 10.0))
                        Detail("Preço em dólar", dollars(10.0))
                        Detail("Taxas", money(0.0))
                        Spacer(Modifier.height(30.dp))
                        Detail("Total a pagar", money(quantity * 50.0))
                        Action("Gerar Pix de ${money(quantity * 50.0)}") { request("create", "pix", JSONObject().put("quantity", quantity)) }
                    }
                    "pix" -> if (order != null) {
                        Heading("Pague ${money(order.quantity * 50.0)} com Pix")
                        Intro("Este pagamento é simulado.")
                        Detail("Pedido", code)
                        Detail("Situação", "Aguardando pagamento")
                        Card(tinted = true) { Subheading("Pix Copia e Cola"); Text("000201…6304") }
                        Spacer(Modifier.height(30.dp))
                        Action("Ver pedido na carteira", outline = true) { view = "wallet" }
                        Action("Simular pagamento") { request("pay", "processing") }
                    }
                    "processing" -> if (order != null) {
                        Heading("Pix recebido")
                        Intro("Recebemos ${money(order.quantity * 50.0)}. Estamos registrando ${shares(order.quantity)}.")
                        Card { Detail("Pagamento", "Confirmado"); Detail("Registro das cotas", "Em andamento") }
                        Intro("O recibo aparece quando o registro terminar.")
                        Action("Ir para minha carteira", outline = true) { view = "wallet" }
                        Action("Consultar registro") { request("register", "receipt") }
                    }
                    "receipt" -> if (order != null) {
                        Heading("Você recebeu ${shares(order.quantity)}")
                        Spacer(Modifier.height(24.dp))
                        Detail("Pedido", code)
                        Detail("Você pagou", money(order.quantity * 50.0))
                        Detail("Investimento", "Cotas Tesouro EUA")
                        Spacer(Modifier.height(30.dp))
                        Action("Ver minhas cotas") { view = "wallet" }
                    }
                    "redeem" -> if (order != null) {
                        Heading("Revise seu resgate")
                        Intro("Confira a quantidade, o valor estimado e a conta que vai receber.")
                        Detail("Você resgata", shares(order.quantity))
                        Detail("Valor estimado", money(order.quantity * 48.5))
                        Detail("Destino do Pix", "Luiza Moya ••42")
                        Detail("Prazo", "Até 1 dia útil")
                        Card(tinted = true) {
                            Subheading("O valor em reais pode mudar")
                            Text("A estimativa depende do câmbio e do valor da cota no momento do resgate.", color = muted)
                        }
                        Spacer(Modifier.height(30.dp))
                        Action("Autorizar resgate simulado") { request("redeem", "redeemed") }
                    }
                    "redeemed" -> {
                        Heading("Resgate concluído")
                        Intro("O resgate simulado foi registrado.")
                        Action("Voltar à carteira") { view = "wallet" }
                    }
                }
            }
            if (error.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Text(error, color = if (welcome) mint else Color(0xFFA43826))
            }
            if (busy) Text("Aguarde…", color = if (welcome) mint else muted)
        }
    }

    @Composable private fun Heading(value: String, light: Boolean = false) =
        Text(value, color = if (light) Color.White else ink, fontSize = if (light) 44.sp else 32.sp,
            lineHeight = if (light) 50.sp else 39.sp, fontWeight = FontWeight.Bold)

    @Composable private fun Subheading(value: String) =
        Text(value, color = ink, fontSize = 19.sp, fontWeight = FontWeight.Bold)

    @Composable private fun Intro(value: String) {
        Spacer(Modifier.height(10.dp))
        Text(value, color = muted, fontSize = 17.sp, lineHeight = 23.sp)
        Spacer(Modifier.height(24.dp))
    }

    @Composable private fun Detail(label: String, value: String) {
        Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = muted, modifier = Modifier.weight(1f))
            Text(value, color = ink, fontWeight = FontWeight.Medium, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
        }
    }

    @Composable private fun Card(tinted: Boolean = false, content: @Composable () -> Unit) {
        Column(Modifier.fillMaxWidth().background(if (tinted) Color(0xFFE0F1E8) else Color.White, RoundedCornerShape(14.dp))
            .border(1.dp, if (tinted) Color.Transparent else Color(0xFFD3E1D9), RoundedCornerShape(14.dp))
            .padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }
    }

    @Composable private fun Action(label: String, light: Boolean = false, outline: Boolean = false, onClick: () -> Unit) {
        Button(onClick = onClick, enabled = !busy, modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp).height(54.dp),
            shape = RoundedCornerShape(14.dp), colors = ButtonDefaults.buttonColors(
                containerColor = if (light) mint else if (outline) paper else green,
                contentColor = if (light) dark else if (outline) green else Color.White)) {
            Text(label, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
    }
}

private fun shares(n: Int) = "$n ${if (n == 1) "cota" else "cotas"}"
private fun money(value: Double) = java.text.NumberFormat.getCurrencyInstance(java.util.Locale("pt", "BR")).format(value)
private fun dollars(value: Double) = java.text.NumberFormat.getCurrencyInstance(java.util.Locale.forLanguageTag("pt-BR"))
    .apply { currency = java.util.Currency.getInstance("USD") }.format(value)
