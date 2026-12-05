package com.arnml.lina

import android.Manifest
import android.app.KeyguardManager
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.Crossfade
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.LiveRegionMode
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
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.util.UUID
import java.io.IOException
import java.io.File

private val WELCOME_SCREENS = setOf(Screen.WELCOME, Screen.CREATE, Screen.UNLOCK)
private val WalletBalanceRadius = 18.dp
private val WalletBalanceShape = RoundedCornerShape(WalletBalanceRadius)
/** The only profile a person can open: their own wallet. */
private const val OWNER_PROFILE = "luiza"

/** Actions that operate on the order currently open. */
private val ORDER_ACTIONS = setOf("pay", "register")

private const val OFFLINE_MESSAGE = "Sem conexão. Tente novamente com o mesmo pedido."
private const val SLOW_MESSAGE = "A resposta está demorando. Toque de novo para continuar o mesmo pedido."
private const val DEFAULT_TIMEOUT_MS = 12000
private const val REGISTER_TIMEOUT_MS = 60000
private const val MAX_ATTEMPTS = 4
private const val RETRY_BACKOFF_MS = 1000L
private const val MAX_RETRY_AFTER_S = 8

/** Safe to repeat: the server keys each of these by an order, redemption or transfer id. */
private val IDEMPOTENT_ACTIONS = setOf("pay", "register", "redeem", "transfer", "continueRedemption", "cancelRedemption")
// Purchases, transfers and redemptions are confirmed with the device passkey before they reach the server.
private val SIGNED_ACTIONS = setOf("create", "transfer", "redeem")
private val TRANSIENT_STATUS = setOf(502, 503, 504)
/** Ready-made demo profiles: the simulated fingerprint lasts long enough to be seen, even when the server is faster. */
private const val DEMO_BIOMETRIC_MS = 1300L
private const val DEMO_BIOMETRIC_DONE_MS = 520L
private val BANK_SCREENS = setOf(Screen.BANK_PAY, Screen.BANK_PAYOUT)
private val VOICE_IDS =setOf("wallet_help", "wallet_help_buy", "wallet_buy_help", "wallet_pending", "wallet_redeem_help", "wallet_transfer_help", "purchase_offer", "pix_code", "pix_waiting", "pix_received", "receipt", "redeem_review", "redeem_active", "redeem_done", "redeem_cancelled", "redeem_failed", "transfer_review", "transfer_done", "create_wallet", "wallet_created", "welcome_new", "welcome_back", "action_required", "fallback", "voice_unavailable")
private val VOICE_ACTIONS = mapOf(
    "wallet_help" to "holdings",
    "wallet_buy_help" to "buy",
    "wallet_pending" to "pending",
    "wallet_redeem_help" to "redeem",
    "wallet_transfer_help" to "transfer",
    "purchase_offer" to "generate-pix",
    "pix_waiting" to "confirm-pix",
    "pix_received" to "register-shares",
    "redeem_review" to "authorize-redemption",
    "redeem_active" to "continue-redemption",
    "transfer_review" to "authorize-transfer",
    "welcome_new" to "create-wallet",
    "welcome_back" to "continue-wallet",
    "create_wallet" to "create-wallet-submit",
)
private const val VOICE_PERMISSION_REQUEST_CODE = 2048
/** How long the app may stay in the background before the saved session asks for the PIN again. */
private const val LOCK_GRACE_MS = 30_000L

class MainActivity : FragmentActivity() {
    private var view by mutableStateOf(Screen.WELCOME)
    private var wallet by mutableStateOf(Wallet())
    private var quantity by mutableIntStateOf(Pricing.MIN_QUANTITY)
    private var orderId by mutableStateOf<String?>(null)
    private var redeemQuantity by mutableIntStateOf(Pricing.MIN_QUANTITY)
    private var redemptionId by mutableStateOf<String?>(null)
    private var transferQuantity by mutableIntStateOf(Pricing.MIN_QUANTITY)
    private var transferId by mutableStateOf<String?>(null)
    /** Name of the wallet kept on this device, shown on the welcome screen; null when there is none. */
    private var savedName by mutableStateOf<String?>(null)
    private var walletName by mutableStateOf("")
    private var justCreated = false
    private var busy by mutableStateOf(false)
    /** Steps already started automatically once (real-time feel); the button stays as a fallback. */
    private val autoSteps = mutableSetOf<String>()
    private var loadingTitle by mutableStateOf("")
    private var loadingDetail by mutableStateOf("")
    private var retrying by mutableStateOf(false)
    private var error by mutableStateOf("")
    private var token: String? = null
    @Volatile private var passkeySheetOpen = false
    private val passkeys by lazy { Passkeys(this) { passkeySheetOpen = it } }
    private var voiceState by mutableStateOf("idle")
    private var voiceHighlightAction by mutableStateOf<String?>(null)
    private var voiceNotice by mutableStateOf("")
    private var voiceRecorder: MediaRecorder? = null
    private var voiceFile: File? = null
    private var voiceStartedAtMs = 0L
    private var voicePlayer: MediaPlayer? = null
    private val voiceCues by lazy {
        val json = resources.openRawResource(R.raw.voice_cues).bufferedReader().use { JSONObject(it.readText()) }
        json.keys().asSequence().associateWith { id ->
            val parts = json.getJSONArray(id)
            List(parts.length()) { index ->
                val part = parts.getJSONObject(index)
                Triple(part.getString("action"), (part.getDouble("from") * 1000).toLong(), (part.getDouble("to") * 1000).toLong())
            }
        }
    }
    private val voiceCueHandler = Handler(Looper.getMainLooper())
    private var isInForeground = true
    /** Profile the screens act for: "luiza" (also every created wallet) or "guardian" (demo only). */
    private var profileId by mutableStateOf(OWNER_PROFILE)
    /** True while a ready-made demo profile is open. Its session is not saved and never asks for the PIN. */
    private var demoSession = false
    /** Session of the ready-made demo profiles, kept while the app runs so Luiza and her trusted person share it. */
    private var demoToken: String? = null
    /** Simulated fingerprint sheet for demo profiles: "scanning", "done" or null. */
    private var biometric by mutableStateOf<String?>(null)
    private var bioSummary by mutableStateOf<List<Pair<String, String>>>(emptyList())
    /** Bank balance before the payout Pix, so Banco Aurora can count up to the new balance. */
    private var bankBefore by mutableStateOf<Double?>(null)
    /** Last share balance shown per profile, so a new balance counts up from it. */
    private val shownBalances = mutableMapOf<String, Int>()
    private var unlockPromptShowing = false
    /** When the app last left the foreground (elapsedRealtime, ms); 0 when it did not leave in a way that can lock. */
    private var pausedAtMs = 0L
    private var welcomePlayed = false
    /** True while the microphone permission dialog is up; it pauses the activity but must not lock the session. */
    private var permissionDialogOpen = false
    private val tokenStore by lazy { TokenStore(this) }
    private val api by lazy { LinaApi(BuildConfig.API_URL) }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.enableEdgeToEdge(window)
        setContent { MaterialTheme { App() } }
        // A saved wallet is offered on the welcome screen ("Continuar como …") next to the ready-made demo profiles.
        if (tokenStore.exists()) savedName = tokenStore.name()
    }

    override fun onDestroy() {
        stopVoicePlayback()
        voiceRecorder?.let { recorder -> runCatching { recorder.stop() }; recorder.release() }
        voiceFile?.delete()
        super.onDestroy()
    }

    override fun onPause() {
        isInForeground = false
        cancelVoiceRecording()
        stopVoicePlayback()
        if (!isChangingConfigurations && !demoSession && !unlockPromptShowing && !passkeySheetOpen && !permissionDialogOpen && tokenStore.exists() && token != null) {
            // The session stays open for a short grace period; onResume decides whether it is still valid.
            pausedAtMs = SystemClock.elapsedRealtime()
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        isInForeground = true
        val pausedAt = pausedAtMs
        pausedAtMs = 0L
        // Away longer than the grace period: lock again. Short trips (a notification, a quick app switch) do not ask for the PIN.
        if (pausedAt != 0L && token != null && SystemClock.elapsedRealtime() - pausedAt >= LOCK_GRACE_MS) {
            token = null
            view = Screen.UNLOCK
            unlock()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != VOICE_PERMISSION_REQUEST_CODE) return
        permissionDialogOpen = false
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) startVoiceRecording()
        else playVoiceResponse("voice_unavailable", "Permita o microfone para perguntar à Lina.")
    }

    // ---- Session -----------------------------------------------------------

    private fun unlock() {
        if (unlockPromptShowing) return
        val allowed = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (BiometricManager.from(this).canAuthenticate(allowed) != BiometricManager.BIOMETRIC_SUCCESS) {
            view = Screen.UNLOCK
            error = "Configure a digital ou senha de bloqueio do aparelho para proteger a Lina."
            return
        }
        view = Screen.UNLOCK
        showDevicePrompt("Desbloquear Lina", "Continue na sessão salva neste aparelho", allowed, ::restoreSession)
    }

    /**
     * Opens a ready-made demo profile ("luiza" or "guardian"). No Credential Manager: the server signs its
     * operations with the profile's server-held key. The demo session lives only while the app runs and never
     * replaces a wallet saved on this device.
     */
    private fun enterDemo(identity: String) {
        if (busy) return
        error = ""
        busy = true
        retrying = false
        profileId = identity
        view = Screen.LOADING
        Thread {
            try {
                val response = try {
                    api.call(demoToken, JSONObject().put("action", "signIn").put("profileId", identity))
                } catch (failure: ApiException) {
                    // The kept demo session expired: start a fresh one.
                    if (demoToken == null || failure.status !in setOf(400, 401, 403, 404)) throw failure
                    demoToken = null
                    api.call(null, JSONObject().put("action", "signIn").put("profileId", identity))
                }
                response.sessionToken?.let { demoToken = it }
                runOnUiThread {
                    token = demoToken
                    demoSession = true
                    orderId = null
                    redemptionId = null
                    transferId = null
                    welcomePlayed = false
                    wallet = response.wallet
                    view = Screen.WALLET
                    busy = false
                }
            } catch (failure: Exception) {
                runOnUiThread {
                    error = when (failure) {
                        is java.net.SocketTimeoutException -> SLOW_MESSAGE
                        is IOException -> OFFLINE_MESSAGE
                        else -> failure.message ?: "Não foi possível abrir a demonstração. Tente de novo."
                    }
                    profileId = OWNER_PROFILE
                    view = Screen.WELCOME
                    busy = false
                }
            }
        }.start()
    }

    /**
     * Ready-made demo profiles: the server signs the operation while the screen plays a short simulated
     * fingerprint over the readable [summary]. Runs off the main thread; returns the proof or null.
     */
    private fun demoProof(action: String, body: JSONObject, summary: List<Pair<String, String>>): JSONObject? {
        val target = JSONObject()
            .put("action", action)
            .put("id", body.optString("transferId").ifEmpty { body.optString("redemptionId") })
            .put("quantity", if (body.has("quantity")) body.get("quantity") else "")
            .put("toIdentity", body.optString("toIdentity"))
        runOnUiThread { bioSummary = summary; biometric = "scanning" }
        try {
            val started = SystemClock.elapsedRealtime()
            val proof = api.demoSign(token, profileId, target)
            val left = DEMO_BIOMETRIC_MS - (SystemClock.elapsedRealtime() - started)
            if (left > 0) Thread.sleep(left)
            if (proof == null) return null
            runOnUiThread { biometric = "done" }
            Thread.sleep(DEMO_BIOMETRIC_DONE_MS)
            return proof
        } finally {
            runOnUiThread { biometric = null }
        }
    }

    /** Readable summary of a signed operation, shown on the simulated fingerprint sheet. */
    private fun summaryFor(action: String, body: JSONObject): List<Pair<String, String>> {
        val quantity = body.optInt("quantity", 1)
        return when (action) {
            "create" -> listOf("Operação" to "Compra de cotas", "Quantidade" to shares(quantity), "Valor" to purchaseValue(quantity), "Pagamento" to "Pix")
            "redeem" -> listOf("Operação" to "Resgate de cotas", "Quantidade" to shares(quantity), "Valor estimado" to redemptionValue(quantity), "Destino do Pix" to wallet.profile.pixDestination)
            "transfer" -> listOf("Operação" to "Transferência de cotas", "Quantidade" to shares(quantity), "Valor estimado" to redemptionValue(quantity), "Destino" to transferReceiverName())
            else -> emptyList()
        }
    }

    private fun transferReceiverName() = if (profileId == "guardian") "Luiza Moya" else "Pessoa de confiança"

    /** Opens Banco Aurora (fictional). For the payout, [before] is the balance before the Pix arrived. */
    private fun openBank(target: Screen, before: Double? = null) {
        error = ""
        bankBefore = before
        view = target
    }

    /**
     * Creating the passkey already asks the person for the screen lock (user verification is required), so the
     * wallet does not ask for it a second time here. This only checks that the device has a screen lock at all.
     */
    private fun confirmWalletCreation() {
        if (busy || unlockPromptShowing) return
        error = ""
        if (getSystemService(KeyguardManager::class.java)?.isDeviceSecure != true) {
            error = "Configure um PIN, padrão ou senha de bloqueio de tela para criar sua carteira."
            return
        }
        createConfirmedWallet()
    }

    private fun createConfirmedWallet() {
        if (view != Screen.CREATE || busy) return
        // A created wallet is a new session with a real passkey, never the demo session.
        token = null
        demoSession = false
        profileId = OWNER_PROFILE
        request(
            "signIn", Screen.WALLET,
            JSONObject().put("profileId", OWNER_PROFILE).put("displayName", walletName.trim()),
            slow = "Criando sua carteira" to "O Android pode pedir para salvar a chave da sua carteira.",
        )
    }

    private fun showDevicePrompt(title: String, subtitle: String, allowed: Int, onConfirmed: () -> Unit) {
        unlockPromptShowing = true
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    unlockPromptShowing = false
                    onConfirmed()
                }

                override fun onAuthenticationError(code: Int, message: CharSequence) {
                    unlockPromptShowing = false
                    error = message.toString()
                }
            })
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setAllowedAuthenticators(allowed)
                .build()
        )
    }

    private fun restoreSession() {
        try {
            token = tokenStore.load()
            profileId = OWNER_PROFILE
            demoSession = false
            request(null, Screen.WALLET)
        } catch (_: Exception) {
            tokenStore.clear()
            token = null
            savedName = null
            view = Screen.WELCOME
        }
    }

    // ---- Server calls ------------------------------------------------------

    /**
     * Calls the API, retrying transient failures (dropped connection, timeout, 502/503/504).
     * Only wallet reads and actions the server treats as idempotent are repeated: a repeated
     * "create" could open a second order, so it fails fast and the person decides.
     */
    private fun callWithRetry(body: JSONObject?, action: String?): ApiResponse {
        val repeatable = action == null || action in IDEMPOTENT_ACTIONS
        // Registering on Sepolia waits for chain confirmation, which can outlast the default timeout.
        val readTimeout = if (action == "register") REGISTER_TIMEOUT_MS else DEFAULT_TIMEOUT_MS
        var attempt = 0
        var timeouts = 0
        while (true) {
            try {
                return api.call(token, body, readTimeout, profileId)
            } catch (failure: Exception) {
                attempt++
                val timedOut = failure is java.net.SocketTimeoutException
                if (timedOut) timeouts++
                val transient = timedOut || failure is IOException ||
                    (failure is ApiException && failure.status in TRANSIENT_STATUS)
                // A second timeout means the server is genuinely slow; stop instead of waiting minutes.
                if (!repeatable || !transient || attempt >= MAX_ATTEMPTS || timeouts > 1) throw failure
                runOnUiThread { retrying = true }
                val hinted = (failure as? ApiException)?.retryAfterSeconds?.coerceIn(1, MAX_RETRY_AFTER_S)?.times(1000L)
                // 1s, 2s, 4s: long enough to ride out a typical mobile reconnect.
                Thread.sleep(hinted ?: (RETRY_BACKOFF_MS shl (attempt - 1)))
            }
        }
    }

    /**
     * Runs [action] (or a plain wallet read when null) and shows [next] on success, or the screen [nextFor]
     * picks from the updated wallet. [inline] keeps the current screen (with its own busy state) instead of
     * the full-screen loading panel.
     */
    private fun request(
        action: String?,
        next: Screen,
        extra: JSONObject = JSONObject(),
        slow: Pair<String, String>? = null,
        inline: Boolean = false,
        nextFor: ((before: Wallet, after: Wallet) -> Screen)? = null,
    ) {
        val previousView = view
        val creating = extra.has("displayName")
        val walletBefore = wallet
        val loadingCopy = if (inline) null else slow ?: when (action) {
            "create" -> "Gerando seu Pix" to "Estamos preparando o código Pix do seu pedido."
            "pay" -> "Confirmando seu Pix" to "Estamos atualizando o pagamento do pedido."
            "register" -> "Consultando o registro" to "O registro público está confirmando suas cotas. Isso pode levar até 1 minuto; você não precisa pagar de novo."
            else -> null
        }
        if (loadingCopy != null) {
            loadingTitle = loadingCopy.first
            loadingDetail = loadingCopy.second
            view = Screen.ACTION_LOADING
        }
        busy = true
        retrying = false
        error = ""
        if (action == "signIn" && slow == null) view = Screen.LOADING
        Thread {
            try {
                val body = action?.let {
                    extra.put("action", it)
                    if (!extra.has("profileId")) extra.put("profileId", profileId)
                    if (it in ORDER_ACTIONS) extra.put("orderId", orderId)
                    extra
                }
                if (body != null && action in SIGNED_ACTIONS) {
                    // Demo profiles: server-signed proof plus a simulated fingerprint. Real wallets: the device passkey.
                    val proof = if (demoSession) demoProof(action!!, body, summaryFor(action, body)) else passkeys.proof(api, token, action!!, body)
                    proof?.let { body.put("passkey", it) }
                }
                val response = callWithRetry(body, action)
                // Only a created wallet is kept on the device (behind the screen lock); demo sessions are not.
                if (creating) {
                    response.sessionToken?.let {
                        token = it
                        tokenStore.save(it)
                    }
                    if (response.signedIn) tokenStore.saveName(response.wallet.profile.displayName)
                    // A new wallet gets its passkey now, while the person is still on the creation step.
                    passkeys.enroll(api, token)
                }
                runOnUiThread {
                    if (creating) {
                        justCreated = true
                        welcomePlayed = false
                        savedName = tokenStore.name()
                    }
                    wallet = response.wallet
                    response.orderId?.let { orderId = it }
                    view = if (!response.signedIn) Screen.WELCOME else nextFor?.invoke(walletBefore, response.wallet) ?: next
                    loadingTitle = ""
                    loadingDetail = ""
                    busy = false
                    retrying = false
                }
            } catch (failure: Exception) {
                runOnUiThread {
                    error = when (failure) {
                        is java.net.SocketTimeoutException -> SLOW_MESSAGE
                        is IOException -> OFFLINE_MESSAGE
                        else -> failure.message ?: OFFLINE_MESSAGE
                    }
                    if (creating) view = Screen.CREATE
                    else if (loadingCopy != null) view = previousView
                    loadingTitle = ""
                    loadingDetail = ""
                    busy = false
                    retrying = false
                }
            }
        }.start()
    }

    private fun voiceScreenFor(screen: Screen): String = when (screen) {
        Screen.WALLET -> "wallet"
        Screen.OFFER -> "offer"
        Screen.PIX -> "pix_waiting"
        Screen.PROCESSING -> "pix_received"
        Screen.RECEIPT -> "receipt"
        Screen.REDEEM -> "redeem"
        Screen.REDEEMED -> "redeem_progress"
        Screen.TRANSFER -> "transfer"
        Screen.TRANSFERRED -> "transferred"
        else -> "welcome"
    }

    private fun voiceContextFor(screen: Screen): String {
        if (screen == Screen.WALLET) {
            val pending = wallet.inProgress.isNotEmpty()
            val canBuy = wallet.chainMode != "invalid"
            val canManage = wallet.balance > 0 && wallet.dailyLimit.remaining > 0 && wallet.chainMode in setOf("simulation", "sepolia")
            return when {
                pending && canManage -> "wallet_pending_holdings"
                pending -> "wallet_pending"
                canBuy && canManage -> "wallet_buy_holdings"
                canBuy -> "wallet_buy"
                canManage -> "wallet_holdings"
                else -> "wallet_general"
            }
        }
        if (screen == Screen.REDEEMED) {
            val state = wallet.redemptions.find { it.id == redemptionId }?.state ?: "unknown"
            return "redeem_$state"
        }
        return when (screen) {
            Screen.OFFER -> "offer"
            Screen.PIX -> "pix_waiting"
            Screen.PROCESSING -> "pix_received"
            Screen.RECEIPT -> "receipt"
            Screen.REDEEM -> "redeem_review"
            Screen.TRANSFER -> "transfer_review"
            Screen.TRANSFERRED -> "transfer_done"
            else -> "unknown"
        }
    }

    @Suppress("DEPRECATION")
    private fun startVoiceRecording() {
        if (voiceState != "idle") return
        val file = File(cacheDir, "lina-question-${System.currentTimeMillis()}.m4a")
        val recorder = MediaRecorder()
        try {
            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(64_000)
                setAudioSamplingRate(16_000)
                setMaxDuration(8_000)
                setMaxFileSize(900_000)
                setOutputFile(file.absolutePath)
                setOnInfoListener { _, what, _ ->
                    if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED || what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED) {
                        runOnUiThread { stopVoiceRecording() }
                    }
                }
                prepare()
                start()
            }
            voiceRecorder = recorder
            voiceFile = file
            voiceStartedAtMs = SystemClock.elapsedRealtime()
            voiceState = "listening"
            voiceNotice = "Ouvindo…"
        } catch (_: Exception) {
            recorder.release()
            file.delete()
            playVoiceResponse("voice_unavailable", "Não consegui iniciar o microfone. Use os botões da tela.")
        }
    }

    private fun stopVoiceRecording() {
        val recorder = voiceRecorder ?: return
        voiceRecorder = null
        val file = voiceFile
        voiceFile = null
        val screenAtStart = voiceScreenFor(view)
        val contextAtStart = voiceContextFor(view)
        val durationSeconds = ((SystemClock.elapsedRealtime() - voiceStartedAtMs) / 1000.0).coerceAtMost(9.0)
        try {
            recorder.stop()
        } catch (_: RuntimeException) {
            recorder.release()
            file?.delete()
            playVoiceResponse("fallback", "Não ouvi a pergunta. Toque no microfone e tente de novo.")
            return
        }
        recorder.release()
        if (file == null || file.length() < 100 || durationSeconds < 0.35) {
            file?.delete()
            playVoiceResponse("fallback", "Fale por mais um instante e tente de novo.")
            return
        }

        voiceState = "processing"
        voiceNotice = "Entendendo sua pergunta…"
        Thread {
            try {
                val reply = api.askVoice(token, file, screenAtStart, contextAtStart, durationSeconds)
                runOnUiThread {
                    if (!isInForeground) {
                        voiceState = "idle"
                    } else if (voiceScreenFor(view) == screenAtStart && voiceContextFor(view) == contextAtStart) playVoiceResponse(reply.audioId)
                    else {
                        voiceState = "idle"
                        voiceNotice = ""
                    }
                    file.delete()
                }
            } catch (_: Exception) {
                runOnUiThread {
                    if (!isInForeground) {
                        voiceState = "idle"
                    } else if (voiceScreenFor(view) == screenAtStart && voiceContextFor(view) == contextAtStart) {
                        voiceState = "idle"
                        playVoiceResponse("voice_unavailable", "A ajuda por voz está indisponível agora. Tente novamente.")
                    } else {
                        voiceState = "idle"
                        voiceNotice = ""
                    }
                    file.delete()
                }
            }
        }.start()
    }

    private fun playVoiceResponse(requestedId: String, notice: String = "") {
        val safeId = requestedId.takeIf { it in VOICE_IDS } ?: "fallback"
        val resource = resources.getIdentifier(safeId, "raw", packageName)
        if (resource == 0) {
            voiceState = "idle"
            voiceHighlightAction = null
            voiceNotice = "Use os botões da tela para continuar."
            return
        }
        stopVoicePlayback()
        val player = MediaPlayer.create(this, resource)
        if (player == null) {
            voiceState = "idle"
            voiceHighlightAction = null
            voiceNotice = "Áudio indisponível agora. Use os botões da tela."
            return
        }
        voiceState = "speaking"
        val cue = voiceCues[safeId]
        voiceHighlightAction = if (cue == null) VOICE_ACTIONS[safeId] else null
        if (cue != null) {
            cue.forEach { (action, from, to) ->
                voiceCueHandler.postDelayed({ voiceHighlightAction = action }, from)
                voiceCueHandler.postDelayed({ voiceHighlightAction = null }, to)
            }
        }
        voiceNotice = notice
        voicePlayer = player
        player.setOnCompletionListener { stopVoicePlayback() }
        player.setOnErrorListener { failedPlayer, _, _ ->
            failedPlayer.release()
            voicePlayer = null
            voiceState = "idle"
            if (safeId == "voice_unavailable") voiceNotice = "Áudio indisponível agora. Use os botões da tela."
            else playVoiceResponse("voice_unavailable", "Não consegui reproduzir a resposta. Tente novamente.")
            true
        }
        player.start()
    }

    private fun stopVoicePlayback() {
        voiceCueHandler.removeCallbacksAndMessages(null)
        voicePlayer?.let { player -> runCatching { player.stop() }; player.release() }
        voicePlayer = null
        voiceHighlightAction = null
        if (voiceState == "speaking") voiceState = "idle"
    }

    private fun cancelVoiceRecording() {
        val recorder = voiceRecorder ?: return
        voiceRecorder = null
        runCatching { recorder.stop() }
        recorder.release()
        voiceFile?.delete()
        voiceFile = null
        voiceState = "idle"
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

    /** "Sair" locks the wallet: the saved session stays on the device, and the welcome screen offers to continue it. */
    private fun lockWallet() {
        token = null
        demoSession = false
        profileId = OWNER_PROFILE
        wallet = Wallet()
        orderId = null
        redemptionId = null
        transferId = null
        welcomePlayed = false
        walletName = ""
        view = Screen.WELCOME
        error = ""
    }

    // ---- UI ----------------------------------------------------------------

    private class PageContent(val body: @Composable () -> Unit, val footer: (@Composable () -> Unit)? = null)

    @Composable
    private fun Action(
        label: String,
        style: ActionStyle = ActionStyle.Primary,
        enabled: Boolean = true,
        voiceAction: String? = null,
        pressFeedback: Boolean = true,
        highlighted: Boolean = false,
        onClick: () -> Unit,
    ) = ActionButton(
        label,
        enabled = enabled,
        style = style,
        busy = busy,
        voiceHighlighted = voiceAction != null && voiceHighlightAction == voiceAction,
        highlighted = highlighted,
        pressFeedback = pressFeedback,
        onClick = onClick,
    )

    @Composable
    private fun App() {
        val onVoiceClick = {
            when (voiceState) {
                "listening" -> stopVoiceRecording()
                "speaking" -> stopVoicePlayback()
                "processing" -> Unit
                else -> if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    startVoiceRecording()
                } else {
                    permissionDialogOpen = true
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), VOICE_PERMISSION_REQUEST_CODE)
                }
            }
        }
        LaunchedEffect(view) {
            if (view != Screen.WALLET) {
                cancelVoiceRecording()
                stopVoicePlayback()
                voiceState = "idle"
                voiceNotice = ""
                when (view) {
                    Screen.CREATE -> playVoiceResponse("create_wallet")
                    Screen.WELCOME -> playVoiceResponse(if (savedName != null) "welcome_back" else "welcome_new")
                    else -> Unit
                }
            } else if (!welcomePlayed) {
                welcomePlayed = true
                val greetingId = if (justCreated) "wallet_created"
                    else if (voiceContextFor(Screen.WALLET).startsWith("wallet_pending")) "wallet_pending" else if (voiceContextFor(Screen.WALLET).startsWith("wallet_buy")) "wallet_help_buy" else "wallet_help"
                justCreated = false
                playVoiceResponse(greetingId)
            }
        }
        BackHandler(enabled = (view == Screen.UNLOCK || view !in setOf(Screen.WELCOME, Screen.WALLET)) && view != Screen.ACTION_LOADING && biometric == null) {
            when (view) {
                Screen.CREATE -> view = Screen.WELCOME
                Screen.UNLOCK -> Unit
                Screen.BANK_PAY -> if (!busy) view = Screen.PIX
                Screen.BANK_PAYOUT -> view = Screen.REDEEMED
                else -> view = Screen.WALLET
            }
        }
        val welcome = view in WELCOME_SCREENS
        val bank = view in BANK_SCREENS
        val localView = LocalView.current
        SideEffect {
            WindowCompat.getInsetsController(window, localView).apply {
                isAppearanceLightStatusBars = !welcome && !bank
                isAppearanceLightNavigationBars = !welcome && !bank
            }
        }
        val order = wallet.orders.find { it.id == orderId }
        val redemption = wallet.redemptions.find { it.id == redemptionId }
        val background by animateColorAsState(if (welcome) Dark else if (bank) BankScreenBg else Paper, tween(250), label = "screenBackground")
        Box(Modifier.fillMaxSize().background(background)) {
            Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
                // No fade between the welcome group and the app group: a crossfade kept the old wallet layer
                // translucent over the welcome screen after "Sair".
                if (welcome) {
                    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 20.dp)) {
                        Crossfade(targetState = view, modifier = Modifier.fillMaxWidth(), animationSpec = tween(140), label = "welcomeTransition") { screen ->
                            Column(Modifier.fillMaxWidth()) { WelcomeScreens(screen) }
                        }
                        if (voiceNotice.isNotBlank()) Text(voiceNotice, color = Mint, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                        if (error.isNotEmpty() && view != Screen.WELCOME) Text(error, color = Amber)
                        if (busy) Text("Aguarde…", color = Mint)
                    }
                } else {
                    // Moving between Lina and Banco Aurora slides like switching apps; other screens rise softly into place.
                    AnimatedContent(
                        targetState = view,
                        modifier = Modifier.fillMaxSize(),
                        transitionSpec = {
                            val appSwitch = (targetState in BANK_SCREENS) != (initialState in BANK_SCREENS)
                            if (appSwitch) {
                                val toBank = targetState in BANK_SCREENS
                                (slideInHorizontally(linaSpring()) { if (toBank) it else -it } + fadeIn(tween(200))) togetherWith
                                    (slideOutHorizontally(linaSpring()) { if (toBank) -it / 3 else it / 3 } + fadeOut(tween(160)))
                            } else {
                                (fadeIn(tween(220, delayMillis = 60)) + slideInVertically(linaSpring()) { it / 14 }) togetherWith fadeOut(tween(120))
                            }
                        },
                        label = "screenTransition",
                    ) { screen ->
                        when (screen) {
                            Screen.BANK_PAY -> order?.let { BankPay(it) }
                            Screen.BANK_PAYOUT -> redemption?.let { BankPayout(it) }
                            else -> Page(screen, pageFor(screen, order, redemption, onVoiceClick), onVoiceClick)
                        }
                    }
                }
            }
            BiometricSheet(biometric, bioSummary)
        }
    }

    private fun payerName() = if (profileId == "guardian") "Pessoa de confiança" else wallet.profile.displayName

    @Composable
    private fun BankPay(order: Order) = BankScreen(
        pay = true,
        amount = order.quantity * Pricing.SHARE_PRICE_BRL,
        orderCode = order.code,
        balance = bankBalance(wallet),
        balanceBefore = null,
        payer = payerName(),
        busy = busy,
        error = error,
        // Paying here calls the same simulated Pix confirmation ("pay") as before; then Lina shows "Pix recebido".
        onConfirm = { request("pay", Screen.PROCESSING, inline = true) },
        onBack = { error = ""; view = Screen.PIX },
    )

    @Composable
    private fun BankPayout(redemption: Redemption) = BankScreen(
        pay = false,
        amount = redemption.valueBrlCents / 100,
        orderCode = null,
        balance = bankBalance(wallet),
        balanceBefore = bankBefore,
        payer = payerName(),
        busy = false,
        error = "",
        onConfirm = {},
        onBack = { view = Screen.REDEEMED },
    )

    /** One scrolling body plus a footer that stays in thumb reach. */
    @Composable
    private fun Page(screen: Screen, content: PageContent, onVoiceClick: () -> Unit) {
        Column(Modifier.fillMaxSize()) {
            if (screen != Screen.LOADING && screen != Screen.ACTION_LOADING) {
            TopBar(titleFor(screen)) {
                    VoiceButton(voiceState, onVoiceClick)
                    Spacer(Modifier.width(8.dp))
                    SignOutButton(enabled = !busy) { lockWallet() }
                }
            }
            if (screen == Screen.ACTION_LOADING) {
                Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 24.dp), contentAlignment = Alignment.Center) { content.body() }
                return@Column
            }
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 8.dp)) {
                if (voiceNotice.isNotBlank()) {
                    Card(tinted = true) {
                        Text(voiceNotice, color = Muted, fontSize = 14.sp, lineHeight = 20.sp,
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    }
                    Spacer(Modifier.height(8.dp))
                }
                if (error.isNotEmpty()) Banner(error)
                if (busy && screen != Screen.LOADING && screen != Screen.PROCESSING && screen != Screen.ACTION_LOADING) Note(if (retrying) "Conexão instável. Tentando de novo…" else "Aguarde…")
                content.body()
            }
            content.footer?.let { footer -> PinnedBar { footer() } }
        }
    }

    private fun titleFor(screen: Screen) = when (screen) {
        Screen.WALLET -> "Minha carteira"
        Screen.OFFER -> "Compra"
        Screen.PIX -> "Pagamento"
        Screen.PROCESSING -> "Registro"
        Screen.ACTION_LOADING -> loadingTitle
        Screen.RECEIPT -> "Recibo"
        Screen.TRANSFER, Screen.TRANSFERRED -> "Transferência"
        Screen.REDEEM, Screen.REDEEMED -> "Resgate"
        else -> ""
    }

    private fun pageFor(screen: Screen, order: Order?, redemption: Redemption?, onVoiceClick: () -> Unit): PageContent = when (screen) {
        Screen.LOADING -> PageContent({ WalletLoadingScreen() })
        Screen.ACTION_LOADING -> PageContent({ LoadingPanel(loadingTitle, loadingDetail) })
        Screen.WALLET -> walletPage(onVoiceClick)
        Screen.OFFER -> offerPage()
        Screen.PIX -> order?.let { pixPage(it) } ?: PageContent({})
        Screen.PROCESSING -> order?.let { processingPage(it) } ?: PageContent({})
        Screen.RECEIPT -> order?.let { receiptPage(it) } ?: PageContent({})
        Screen.TRANSFER -> transferPage()
        Screen.TRANSFERRED -> transferredPage()
        Screen.REDEEM -> redeemPage()
        Screen.REDEEMED -> redemption?.let { redeemedPage(it) } ?: PageContent({})
        else -> PageContent({})
    }

    /** One short hint, only where a first-time user needs it. */
    @Composable
    private fun Stepper(value: Int, canDecrease: Boolean, canIncrease: Boolean, onChange: (Int) -> Unit) {
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            QuantityButton("−", "Diminuir quantidade", canDecrease) { onChange(value - 1) }
            Text("$value", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = Ink)
            QuantityButton("+", "Aumentar quantidade", canIncrease) { onChange(value + 1) }
        }
    }

    @Composable
    private fun TotalRow(label: String, value: String) {
        Row(Modifier.fillMaxWidth().padding(bottom = 6.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
            Text(label, color = Muted, fontSize = 16.sp)
            Text(value, color = Green, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }
    }

    @Composable
    private fun StatusRow(label: String, value: String, done: Boolean, current: Boolean = !done) {
        Row(Modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
            StatusDot(done, current)
            Text(label, color = if (done || current) Ink else Muted, fontWeight = if (current) FontWeight.Bold else FontWeight.SemiBold, fontSize = 16.sp, modifier = Modifier.padding(start = 12.dp).weight(1f))
            Text(value, color = if (current) AmberInk else Muted, fontSize = 15.sp, fontWeight = if (current) FontWeight.Bold else FontWeight.Normal)
        }
    }

    @Composable
    private fun WalletLoadingScreen() {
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
            Heading(if (profileId == "guardian") "Olá, pessoa de confiança" else "Olá, ${(if (demoSession) "Luiza" else savedName ?: "Luiza").substringBefore(" ")}")
            Spacer(Modifier.height(24.dp))
            WalletBalanceCard {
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

    @Composable
    private fun WelcomeScreens(screen: Screen) {
        LinaBrand()
        if (screen != Screen.WELCOME) Spacer(Modifier.height(28.dp))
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
            Spacer(Modifier.height(18.dp))
            Box(Modifier.fillMaxWidth().height(210.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.size(156.dp).background(CircleGreen, RoundedCornerShape(120.dp)))
                val frame = waveFrames[waveFrame]
                Image(painterResource(frame), null, Modifier.width(140.dp).height(205.dp).offset(y = floatOffset.value.dp))
            }
            Spacer(Modifier.height(18.dp))
        }
        val title = when (screen) {
            Screen.WELCOME -> savedName?.let { "Olá, $it" } ?: "Bem-vindo à Lina"
            Screen.CREATE -> "Vamos criar sua carteira"
            Screen.UNLOCK -> "Desbloqueie a Lina"
            else -> ""
        }
        Text(
            title,
            color = Color.White,
            fontSize = 28.sp,
            lineHeight = 34.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.height(8.dp))
        Text(
            when (screen) {
                Screen.WELCOME -> if (savedName != null) "Sua carteira está salva neste aparelho." else "Compre cotas do Tesouro dos EUA com Pix, sem senha nem frase secreta."
                Screen.CREATE -> "Como podemos te chamar? Depois, o celular vai pedir sua digital, rosto ou PIN para criar a chave da carteira. Não existem senhas nem doze palavras."
                Screen.UNLOCK -> "Use a digital ou a senha do aparelho para abrir a sessão salva."
                else -> ""
            },
            color = Mint,
            fontSize = 16.sp,
            lineHeight = 22.sp,
        )
        Spacer(Modifier.height(if (screen == Screen.WELCOME) 26.dp else 24.dp))
        when (screen) {
            Screen.WELCOME -> {
                val saved = savedName
                if (error.isNotEmpty()) {
                    Text(error, color = Amber, fontSize = 15.sp, lineHeight = 21.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    Spacer(Modifier.height(10.dp))
                }
                // Ready-made demo profiles need no sign-up and no passkey; "Criar minha carteira" keeps the real passkey.
                if (saved != null) Action("Continuar como $saved", ActionStyle.Light, voiceAction = "continue-wallet") { error = ""; unlock() }
                ProfileOption("Entrar como Luiza", "Demonstração pronta · sem cadastro", filled = saved == null, enabled = !busy) { enterDemo("luiza") }
                ProfileOption("Entrar como pessoa de confiança", filled = false, enabled = !busy) { enterDemo("guardian") }
                Action(if (saved != null) "Criar outra carteira" else "Criar minha carteira", ActionStyle.Link, voiceAction = "create-wallet") { error = ""; view = Screen.CREATE }
                Spacer(Modifier.height(20.dp))
                Text("Demonstração com cotas fictícias e Pix simulado.", color = Mint.copy(alpha = .8f), fontSize = 13.sp, lineHeight = 18.sp)
            }
            Screen.CREATE -> {
                val trimmedName = walletName.trim()
                val valid = trimmedName.length in 2..24 && trimmedName.firstOrNull()?.isLetter() == true && trimmedName.all { c -> c.isLetter() || c in " '.-" }
                val nameHint = when {
                    walletName.isBlank() -> "Use de 2 a 24 caracteres."
                    trimmedName.length < 2 -> "Digite pelo menos 2 caracteres."
                    trimmedName.length > 24 -> "O nome pode ter no máximo 24 caracteres."
                    trimmedName.firstOrNull()?.isLetter() != true || !trimmedName.all { c -> c.isLetter() || c in " '.-" } -> "Use letras, espaços, apóstrofo, ponto ou hífen."
                    else -> null
                }
                savedName?.let {
                    Text("Esta nova carteira substitui a de $it neste aparelho.", color = Color.White, fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(12.dp))
                }
                val nameInteraction = remember { MutableInteractionSource() }
                val nameFocused by nameInteraction.collectIsFocusedAsState()
                val nameShape = RoundedCornerShape(14.dp)
                BasicTextField(
                    value = walletName,
                    onValueChange = { walletName = it },
                    singleLine = true,
                    enabled = !busy,
                    interactionSource = nameInteraction,
                    textStyle = TextStyle(color = Dark, fontSize = 18.sp),
                    cursorBrush = SolidColor(Dark),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                    modifier = Modifier.fillMaxWidth().background(Paper, nameShape)
                        .border(if (nameFocused) 2.dp else 1.dp, if (nameFocused) Mint else Color(0xFF698478), nameShape)
                        .padding(horizontal = 16.dp, vertical = 16.dp)
                        .semantics { contentDescription = "Seu nome" },
                    decorationBox = { inner ->
                        Box { if (walletName.isEmpty()) Text("Ex.: Ana", color = Muted, fontSize = 18.sp); inner() }
                    },
                )
                if (nameHint != null) {
                    Text(nameHint, color = if (walletName.isBlank()) Mint else Color(0xFFFFD9D2), fontSize = 14.sp, lineHeight = 19.sp,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    Spacer(Modifier.height(8.dp))
                }
                Action("Criar carteira e chave", ActionStyle.Light, enabled = valid, voiceAction = "create-wallet-submit", highlighted = valid) {
                    confirmWalletCreation()
                }
                if (error.isNotEmpty()) ProfileOption("Entrar como Luiza (demonstração)", filled = false, enabled = !busy) { enterDemo("luiza") }
                Action("Voltar", ActionStyle.LightOutline, pressFeedback = false) { view = Screen.WELCOME }
            }
            Screen.UNLOCK -> {
                Action("Desbloquear com digital ou senha", ActionStyle.Light) { unlock() }
                Action("Usar outra carteira", ActionStyle.Link) { error = ""; view = Screen.WELCOME }
            }
            else -> Unit
        }
    }


    // ---- Wallet ------------------------------------------------------------

    @Composable
    private fun WalletBalanceCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
        Column(
            Modifier.fillMaxWidth().heightIn(min = 128.dp)
                .background(Green, WalletBalanceShape).then(modifier)
                .padding(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text("Saldo de cotas", color = Mint, fontSize = 14.sp, lineHeight = 20.sp)
            content()
        }
    }

    private fun walletPage(onVoiceClick: () -> Unit): PageContent {
        // The trusted person's profile has no registry wallet of its own to buy into.
        val guardianOnRegistry = profileId == "guardian" && wallet.chainMode == "sepolia"
        val canInvest = wallet.chainMode != "invalid" && !guardianOnRegistry
        return PageContent(
            body = { WalletScreen(onVoiceClick) },
            footer = {
                // "Investir" stays available while an order is pending: the person can keep buying,
                // and the pending order is reached from its own card ("Acompanhar pedido").
                Action(
                    if (guardianOnRegistry) "Compra disponível no perfil de Luiza" else if (canInvest) "Investir" else "Compra indisponível",
                    enabled = canInvest,
                    voiceAction = "buy",
                ) { startPurchase() }
            },
        )
    }

    @Composable
    private fun WalletScreen(onVoiceClick: () -> Unit) {
        var showActivity by remember { mutableStateOf(false) }
        val registered = wallet.registered
        val inProgress = wallet.inProgress
        val guardian = wallet.profile.id == "guardian"
        val otherName = if (guardian) "Luiza Moya" else "Pessoa de confiança"
        val demoActionsAvailable = wallet.chainMode == "simulation" || wallet.chainMode == "sepolia"
        Heading(if (guardian) "Olá, pessoa de confiança" else "Olá, ${wallet.profile.displayName.substringBefore(" ")}")
        if (wallet.demoProfile) {
            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.background(Amber, RoundedCornerShape(999.dp)).padding(horizontal = 12.dp, vertical = 5.dp)) {
                Box(Modifier.size(7.dp).background(AmberDot, RoundedCornerShape(4.dp)))
                Text("Perfil de demonstração · dados fictícios", color = AmberInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.height(if (wallet.demoProfile) 16.dp else 24.dp))
        val balanceHighlight = if (voiceHighlightAction == "holdings") {
            if (android.animation.ValueAnimator.areAnimatorsEnabled()) {
                val transition = rememberInfiniteTransition(label = "voiceHoldingsShine")
                val progress by transition.animateFloat(
                    initialValue = -0.8f,
                    targetValue = 1.8f,
                    animationSpec = infiniteRepeatable(tween(1250, easing = LinearEasing)),
                    label = "voiceHoldingsShineProgress",
                )
                Modifier.border(2.dp, Mint, WalletBalanceShape).drawWithContent {
                    drawContent()
                    val startX = size.width * progress
                    drawRoundRect(
                        brush = Brush.linearGradient(
                            colors = listOf(Color.Transparent, Color.White.copy(alpha = 0.34f), Color.Transparent),
                            start = Offset(startX, 0f),
                            end = Offset(startX + size.width * 0.6f, size.height),
                        ),
                        cornerRadius = androidx.compose.ui.geometry.CornerRadius(WalletBalanceRadius.toPx()),
                    )
                }
            } else Modifier.border(2.dp, Mint, WalletBalanceShape)
        } else Modifier
        WalletBalanceCard(balanceHighlight) {
            // Counts up from the balance this profile showed last (e.g. after the receipt or a transfer).
            val key = wallet.profile.id
            val from = shownBalances[key]
            SideEffect { shownBalances[key] = wallet.balance }
            CountUpText(wallet.balance.toDouble(), from?.toDouble(), ::sharesCount, Color.White, 34)
        }
        if (demoActionsAvailable) {
            Spacer(Modifier.height(12.dp))
            Note("Limite diário de saída: ${shares(wallet.dailyLimit.remaining)} · renova à meia-noite")
        }
        if (wallet.chainMode == "sepolia") {
            Spacer(Modifier.height(14.dp))
            Card(title = "Suas cotas ficam num registro público") {
                Detail("Registro", "Público, em ambiente de teste")
                Detail("No registro", "Compra, transferência e resgate")
                Detail("Taxa de rede", "Paga pela Lina")
                Detail("Simulado", "Pix e login", divider = false)
                wallet.chainAddress?.let { address ->
                    val uriHandler = LocalUriHandler.current
                    LinkButton("Conferir registro da carteira", compact = true) { uriHandler.openUri(registryAddressUrl(address)) }
                }
            }
        }
        if (wallet.chainMode == "invalid") {
            Spacer(Modifier.height(12.dp))
            Banner("Rede indisponível. Corrija a configuração para comprar, resgatar ou transferir.")
        }
        if (wallet.balance > 0) {
            Spacer(Modifier.height(20.dp))
            Subheading("Seus investimentos")
            Spacer(Modifier.height(10.dp))
            Card {
                Text("Cotas Tesouro EUA", color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Detail("Valor de referência na compra", purchaseValue(wallet.balance))
                Detail("Valor atual estimado", redemptionValue(wallet.balance), divider = false)
                Action(if (guardian) "Transferir para Luiza" else "Transferir para pessoa de confiança", ActionStyle.Outline,
                    enabled = wallet.dailyLimit.remaining > 0 && demoActionsAvailable, voiceAction = "transfer") { reviewTransfer() }
                Action("Resgatar cotas", ActionStyle.Outline,
                    enabled = wallet.dailyLimit.remaining > 0 && demoActionsAvailable, voiceAction = "redeem") { reviewRedeem() }
            }
        }
        if (wallet.balance == 0 && registered.isEmpty() && inProgress.isEmpty()) {
            Spacer(Modifier.height(20.dp))
            Subheading("Você ainda não tem cotas")
            Spacer(Modifier.height(4.dp))
            Text("Compre cotas do Tesouro dos EUA para começar.", color = Muted, fontSize = 15.sp, lineHeight = 22.sp)
        }
        inProgress.forEach { item ->
            Spacer(Modifier.height(16.dp))
            Card(tinted = true) {
                Text("Compra em andamento", color = Ink, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Text("${shares(item.quantity)} · ${purchaseValue(item.quantity)}", color = Ink, fontSize = 16.sp)
                Note(if (item.state == OrderState.WAITING_PIX) "Pix aguardando" else "Pix recebido · registro pendente")
                Action("Acompanhar pedido", ActionStyle.Outline, voiceAction = "pending") { openOrder(item) }
            }
        }
        val hasActivity = registered.isNotEmpty() || wallet.redemptions.isNotEmpty() || wallet.transfers.isNotEmpty()
        if (hasActivity) {
            Spacer(Modifier.height(12.dp))
            LinkButton(if (showActivity) "Ocultar atividade" else "Ver atividade recente") { showActivity = !showActivity }
            if (showActivity) {
                if (registered.isNotEmpty()) {
                    Subheading("Compras concluídas")
                    registered.forEach { item -> Action("Ver recibo · ${shares(item.quantity)}", ActionStyle.Outline) { openOrder(item) } }
                }
                if (wallet.redemptions.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Subheading("Resgates")
                    wallet.redemptions.forEach { item -> Action("Ver resgate · ${shares(item.quantity)} · ${redemptionStatus(item.state)}", ActionStyle.Outline) { openRedemption(item) } }
                }
                if (wallet.transfers.isNotEmpty()) {
                    Spacer(Modifier.height(8.dp))
                    Subheading("Transferências")
                    wallet.transfers.forEach { item ->
                        val received = item.toIdentity == wallet.profile.id
                        Card(tinted = true) {
                            Text(if (received) "Recebidas de $otherName" else "Enviadas para $otherName", color = Ink, fontWeight = FontWeight.Bold)
                            Note("${shares(item.quantity)} · ${if (item.chainTxHash != null) "anotadas no registro público" else "registradas na demonstração"}")
                            item.chainTxHash?.let { hash ->
                                val uriHandler = LocalUriHandler.current
                                LinkButton("Conferir registro", compact = true) { uriHandler.openUri(registryTxUrl(hash)) }
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        val webHandler = LocalUriHandler.current
        LinkButton("Recuperação e trilha de auditoria na versão web", compact = true) { webHandler.openUri(BuildConfig.API_URL) }
    }


    // ---- Purchase ----------------------------------------------------------

    private fun offerPage() = PageContent(
        body = {
            Heading("Cotas Tesouro EUA")
            Intro("Cada cota representa uma parte de uma carteira de títulos dos EUA.")
            Card(tinted = true) {
                Subheading("Quantidade de cotas")
                Note("${purchaseValue(1)} por cota nesta cotação")
                Stepper(quantity, quantity > Pricing.MIN_QUANTITY, quantity < Pricing.MAX_QUANTITY) { quantity = it }
            }
            Spacer(Modifier.height(20.dp))
            Text("Detalhes da cotação", color = Green, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(2.dp))
            Detail("Câmbio", "US$ 1 = ${money(Pricing.USD_BRL_RATE)}")
            Detail("Preço por cota", dollars(Pricing.SHARE_PRICE_USD))
            Detail("Taxas", money(0.0))
            Detail("Taxa de rede", "Paga pela Lina", divider = false)
            if (wallet.chainMode == "invalid") {
                Spacer(Modifier.height(12.dp))
                Banner("Compra indisponível. Corrija a configuração da rede para gerar um Pix.")
            }
        },
        footer = {
            TotalRow("Total a pagar", purchaseValue(quantity))
            Action("Gerar Pix de ${purchaseValue(quantity)}", enabled = wallet.chainMode != "invalid", voiceAction = "generate-pix") {
                request("create", Screen.PIX, JSONObject().put("quantity", quantity))
            }
        },
    )

    private fun pixPage(order: Order) = PageContent(
        body = {
            Heading("Pague com Pix")
            PixStepper(0)
            order.pixCode?.let {
                PixCodeCard(it, purchaseValue(order.quantity))
                Spacer(Modifier.height(10.dp))
            }
            Detail("Pedido", order.code)
            Row(Modifier.fillMaxWidth().padding(vertical = 11.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Situação", color = Muted, fontSize = 15.sp)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatusDot(false)
                    Text("Aguardando pagamento", color = Ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        },
        footer = {
            // Opens the fictional Banco Aurora inside the app; paying there confirms the simulated Pix.
            Action("Pagar no app do banco", voiceAction = "confirm-pix") { openBank(Screen.BANK_PAY) }
            Action("Ver pedido na carteira", ActionStyle.Outline) { view = Screen.WALLET }
        },
    )

    private fun processingPage(order: Order) = PageContent(
        body = {
            val invalid = wallet.chainMode == "invalid"
            Heading("Pix recebido")
            Intro(if (invalid) "Pedido salvo. O registro volta quando a rede estiver disponível." else "Seu pagamento chegou. Agora consulte o registro para receber as cotas.")
            PixStepper(1)
            Card {
                StatusRow("Pagamento", "Confirmado · ${purchaseValue(order.quantity)}", true)
                StatusRow("Registro das cotas", if (invalid) "Indisponível" else if (busy) "Registrando…" else "Aguardando consulta", false)
            }
            Spacer(Modifier.height(12.dp))
            if (busy && !invalid) {
                LoadingPanel(
                    if (retrying) "Conexão instável" else "Registrando suas cotas",
                    if (retrying) "Tentando de novo o mesmo pedido. Não precisa pagar outra vez." else "O registro público confirma em até 1 minuto. Pode manter o app aberto.",
                )
                Spacer(Modifier.height(12.dp))
            }
            Note("Pedido ${order.code}")
            if (!invalid && !busy) Note("Se falhar, tente de novo. O pedido será retomado sem novo Pix.")
            LaunchedEffect(order.id) {
                if (!invalid && autoSteps.add("register:${order.id}")) {
                    delay((2000L..5000L).random())
                    if (!busy && view == Screen.PROCESSING) request("register", Screen.RECEIPT)
                }
            }
        },
        footer = {
            Action("Consultar registro", enabled = wallet.chainMode != "invalid", voiceAction = "register-shares") { request("register", Screen.RECEIPT) }
            Action("Ver carteira", ActionStyle.Outline) { view = Screen.WALLET }
        },
    )

    private fun receiptPage(order: Order) = PageContent(
        body = {
            Heading("Você recebeu ${shares(order.quantity)}")
            PixStepper(2)
            // The receipt slides down into place, like paper coming out of a slot.
            val slide = remember { Animatable(if (motionEnabled()) 1f else 0f) }
            LaunchedEffect(Unit) { delay(350); slide.animateTo(0f, spring(dampingRatio = .55f, stiffness = 90f)) }
            Box(Modifier.fillMaxWidth().clipToBounds()) { Column(
                Modifier.fillMaxWidth().graphicsLayer { translationY = -slide.value * size.height * 1.04f; alpha = 1f - slide.value * .6f }
                    .background(Color.White, RoundedCornerShape(16.dp)).border(1.dp, CardBorder, RoundedCornerShape(16.dp))
                    .padding(16.dp)
                    .semantics { contentDescription = "Recibo da compra" },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    SuccessBadge()
                    Text("Recibo da compra", color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(8.dp))
                Detail("Pedido", order.code)
                Detail("Você pagou", purchaseValue(order.quantity))
                Detail("Investimento", "Cotas Tesouro EUA")
                Detail("Taxa de rede", "Paga pela Lina", divider = order.chainTxHash != null)
                order.chainTxHash?.let { hash ->
                    Spacer(Modifier.height(8.dp))
                    Note("Compra anotada no registro público.")
                    val uriHandler = LocalUriHandler.current
                    LinkButton("Conferir registro", compact = true) { uriHandler.openUri(registryTxUrl(hash)) }
                }
            } }
        },
        footer = {
            Action("Ver minhas cotas") { view = Screen.WALLET }
        },
    )

    // ---- Transfer ----------------------------------------------------------

    private fun transferPage(): PageContent {
        val receiverId = if (profileId == "guardian") "luiza" else "guardian"
        val receiver = transferReceiverName()
        val maxQuantity = minOf(wallet.balance, wallet.dailyLimit.remaining)
        return PageContent(
            body = {
                Heading("Revise a transferência")
                Intro("Confira a quantidade e o destino antes de autorizar.")
                Card(tinted = true) {
                    Subheading("Quantidade de cotas")
                    Note("Você tem ${shares(wallet.balance)} · limite hoje: ${shares(wallet.dailyLimit.remaining)}")
                    Stepper(transferQuantity, transferQuantity > Pricing.MIN_QUANTITY, transferQuantity < maxQuantity) { changeTransferQuantity(it) }
                }
                Spacer(Modifier.height(16.dp))
                Detail("Valor equivalente (estimado)", redemptionValue(transferQuantity))
                Detail("Carteira de destino", receiver)
                Detail("Limite restante depois", shares((wallet.dailyLimit.remaining - transferQuantity).coerceAtLeast(0)), divider = false)
                Spacer(Modifier.height(12.dp))
                if (wallet.chainMode == "invalid") Banner("Transferência indisponível. Corrija a configuração da rede.")
                else Card(tinted = true, title = if (wallet.chainMode == "sepolia") "Transferência no registro público" else "Transferência simulada") {
                    Note(if (wallet.chainMode == "sepolia") "As cotas vão para a carteira de destino no registro público, com link para conferir. O limite diário também vale lá." else "A carteira de destino atualiza na hora. Nenhum ativo real é movimentado.")
                }
                if (wallet.demoProfile) {
                    Spacer(Modifier.height(10.dp))
                    Note("Ao confirmar, a digital é simulada e a Lina assina por este perfil de demonstração.")
                }
            },
            footer = {
                Action("Transferir ${shares(transferQuantity)}", enabled = wallet.chainMode != "invalid" && transferQuantity <= maxQuantity, voiceAction = "authorize-transfer") {
                    request(
                        "transfer",
                        Screen.TRANSFERRED,
                        JSONObject().put("transferId", transferId).put("quantity", transferQuantity).put("toIdentity", receiverId),
                        slow = "Transferindo suas cotas" to "O registro público está anotando a transferência. Isso pode levar até 1 minuto.",
                    )
                }
                Action("Voltar", ActionStyle.Outline) { view = Screen.WALLET }
            },
        )
    }

    private fun transferredPage() = PageContent(
        body = {
            val sent = if (transferQuantity == 1) "transferida" else "transferidas"
            SuccessBadge()
            Spacer(Modifier.height(12.dp))
            Heading("Transferência concluída")
            val destination = if (profileId == "guardian") "Luiza Moya" else "a pessoa de confiança"
            Intro("${shares(transferQuantity)} $sent para a carteira de $destination.")
            Detail("Situação", if (wallet.chainMode == "sepolia") "Anotada no registro público" else "Registrada na demonstração", divider = false)
            val hash = if (wallet.chainMode == "sepolia") wallet.transfers.find { it.id == transferId }?.chainTxHash else null
            if (hash != null) {
                Spacer(Modifier.height(12.dp))
                Note("Transferência anotada no registro público.")
                val uriHandler = LocalUriHandler.current
                Action("Conferir registro", ActionStyle.Outline) { uriHandler.openUri(registryTxUrl(hash)) }
            }
        },
        footer = { Action("Voltar à carteira") { view = Screen.WALLET } },
    )

    // ---- Redeem ------------------------------------------------------------

    private fun redeemPage(): PageContent {
        val maxQuantity = minOf(wallet.balance, wallet.dailyLimit.remaining)
        return PageContent(
            body = {
                Heading("Revise seu resgate")
                Intro("Confira cotas, valor estimado e destino Pix.")
                Card(tinted = true) {
                    Subheading("Quantidade de cotas")
                    Note("Você tem ${shares(wallet.balance)} · limite hoje: ${shares(wallet.dailyLimit.remaining)}")
                    Stepper(redeemQuantity, redeemQuantity > Pricing.MIN_QUANTITY, redeemQuantity < maxQuantity) { changeRedeemQuantity(it) }
                }
                Spacer(Modifier.height(16.dp))
                Detail("Você resgata", shares(redeemQuantity))
                Detail("Valor estimado", redemptionValue(redeemQuantity))
                Detail("Destino do Pix", wallet.profile.pixDestination)
                Detail("Limite restante depois", shares((wallet.dailyLimit.remaining - redeemQuantity).coerceAtLeast(0)))
                Detail("Prazo", "Até 1 dia útil", divider = false)
                Spacer(Modifier.height(12.dp))
                Card(tinted = true, title = "Estimativa variável") { Note("Câmbio e preço da cota podem mudar até o resgate.") }
                Spacer(Modifier.height(10.dp))
                when (wallet.chainMode) {
                    "sepolia" -> Card(title = "Pix simulado, baixa das cotas real") {
                        Note("O Pix não será enviado. As cotas resgatadas recebem baixa no registro público e o comprovante traz o link para conferir.")
                    }
                    "invalid" -> Banner("Resgate indisponível. Corrija a configuração da rede.")
                    else -> Note("Demonstração: Pix não enviado.")
                }
                if (wallet.demoProfile) {
                    Spacer(Modifier.height(10.dp))
                    Note("Ao confirmar, a digital é simulada e a Lina assina por este perfil de demonstração.")
                }
            },
            footer = {
                Action("Confirmar resgate de ${shares(redeemQuantity)}", enabled = wallet.chainMode != "invalid" && redeemQuantity >= Pricing.MIN_QUANTITY && redeemQuantity <= wallet.balance && redeemQuantity <= wallet.dailyLimit.remaining, voiceAction = "authorize-redemption") {
                    request("redeem", Screen.REDEEMED, JSONObject().put("redemptionId", redemptionId).put("quantity", redeemQuantity),
                        slow = "Reservando suas cotas" to "Estamos confirmando sua autorização e reservando as cotas do resgate.")
                }
                Action("Voltar", ActionStyle.Outline) { view = Screen.WALLET }
            },
        )
    }

    private fun redeemedPage(redemption: Redemption): PageContent {
        val finalized = redemption.state == "finalized"
        val cancelled = redemption.state == "cancelled"
        val failed = redemption.state == "failed"
        val continueLabel = when (redemption.state) {
            "locked" -> "Conferir pedido"
            "verified" -> if (wallet.chainMode == "sepolia") "Dar baixa nas cotas e liberar Pix simulado" else "Liberar Pix simulado"
            "burning" -> "Continuar baixa das cotas"
            "pix_credited" -> "Finalizar cotas"
            else -> null
        }
        val cancellable = redemption.state in setOf("locked", "verified") && wallet.chainMode != "invalid"
        return PageContent(
            body = {
                if (finalized) {
                    SuccessBadge()
                    Spacer(Modifier.height(12.dp))
                }
                val (title, description) = when (redemption.state) {
                    "locked" -> "Cotas reservadas" to "Pedido aguardando conferência."
                    "verified" -> "Pedido conferido" to "Quantidade, valor e destino validados."
                    "burning" -> "Dando baixa nas cotas" to "Anotando a baixa das cotas no registro público. Consulte novamente para continuar o mesmo pedido."
                    "pix_credited" -> "Pagamento registrado" to "Pix registrado; cotas aguardam finalização."
                    "finalized" -> "Resgate concluído" to "Cotas finalizadas; pagamento simulado registrado."
                    "cancelled" -> "Resgate cancelado" to "Cotas devolvidas antes da liberação do Pix."
                    "failed" -> "Resgate não concluído" to "Falha na operação; cotas devolvidas."
                    else -> "Resgate em andamento" to "Consulte novamente para continuar o mesmo pedido."
                }
                Heading(title)
                Intro(description)
                if (!cancelled && !failed) {
                    Detail("Quantidade", shares(redemption.quantity))
                    Detail("Valor estimado", redemptionValue(redemption.quantity))
                    Detail("Destino do Pix", redemption.pixDestination, divider = false)
                    Spacer(Modifier.height(12.dp))
                }
                val returned = redemption.state in setOf("cancelled", "failed")
                val stages = listOf(
                    (if (returned) "Cotas devolvidas" else "Cotas reservadas") to true,
                    "Pedido conferido" to (redemption.state in setOf("verified", "pix_credited", "finalized")),
                    "Pagamento Pix" to (redemption.state in setOf("pix_credited", "finalized")),
                    "Cotas finalizadas" to (redemption.state == "finalized"),
                )
                Card {
                    stages.forEachIndexed { index, (label, done) ->
                        val current = when (redemption.state) {
                            "locked" -> index == 1
                            "verified", "burning" -> index == 2
                            "pix_credited" -> index == 3
                            else -> false
                        }
                        StatusRow(
                            label,
                            when {
                                done -> "Concluída"
                                current -> "Agora"
                                returned -> "Não realizada"
                                else -> "A seguir"
                            },
                            done,
                            current,
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                if (wallet.chainMode == "sepolia") {
                    Note("Pix simulado e não enviado. As cotas recebem baixa no registro público.")
                    redemption.burnTxHash?.let { hash ->
                        val uriHandler = LocalUriHandler.current
                        LinkButton("Conferir registro", compact = true) { uriHandler.openUri(registryTxUrl(hash)) }
                    }
                } else if (wallet.chainMode == "invalid" && continueLabel != null) Banner("Resgate indisponível. Tente novamente mais tarde.")
                else Note("Etapas simuladas.")
            },
            footer = {
                if (redemption.paidOut) Action("Ver Pix no app do banco", ActionStyle.Outline) { openBank(Screen.BANK_PAYOUT) }
                if (continueLabel != null && wallet.chainMode != "invalid") {
                    Action(continueLabel, voiceAction = "continue-redemption") {
                        val burns = wallet.chainMode == "sepolia"
                        val writeOff = "Dando baixa nas cotas" to "O registro público está anotando a baixa das cotas. Isso pode levar até 1 minuto; você não precisa pedir de novo."
                        val stateBefore = redemption.state
                        val balanceBefore = bankBalance(wallet)
                        request("continueRedemption", Screen.REDEEMED, JSONObject().put("redemptionId", redemption.id), slow = when (redemption.state) {
                            "locked" -> "Conferindo seu pedido" to "Estamos verificando a quantidade, o valor e o destino do resgate."
                            "verified" -> if (burns) writeOff else "Liberando o Pix simulado" to "Estamos creditando o Pix simulado do resgate."
                            "burning" -> writeOff
                            else -> "Finalizando suas cotas" to "Estamos registrando o resgate e atualizando seu saldo."
                        }) { _, after ->
                            // The payout Pix just arrived: switch to Banco Aurora to show it landing.
                            val stateAfter = after.redemptions.find { it.id == redemption.id }?.state
                            if (stateBefore != "pix_credited" && stateAfter == "pix_credited") {
                                bankBefore = balanceBefore
                                Screen.BANK_PAYOUT
                            } else Screen.REDEEMED
                        }
                    }
                }
                if (continueLabel != null) Action("Continuar depois", ActionStyle.Outline) { view = Screen.WALLET }
                else Action("Voltar à carteira") { view = Screen.WALLET }
                if (cancellable) {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        LinkButton("Cancelar e devolver cotas", enabled = !busy) {
                            request("cancelRedemption", Screen.WALLET, JSONObject().put("redemptionId", redemption.id))
                        }
                    }
                }
            },
        )
    }
}
