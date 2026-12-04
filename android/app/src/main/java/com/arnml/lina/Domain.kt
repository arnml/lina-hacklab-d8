package com.arnml.lina

import java.text.NumberFormat
import java.util.Currency
import java.util.Locale

/** Order states as returned by the server (see web/lib/orders.mjs). */
object OrderState {
    const val WAITING_PIX = "waiting_pix"
    const val PIX_RECEIVED = "pix_received"
    const val REGISTERED = "registered"
}

/** Fictitious pricing, matching web/lib/orders.mjs. */
object Pricing {
    const val MIN_QUANTITY = 1
    const val MAX_QUANTITY = 10
    const val SHARE_PRICE_USD = 10.0
    const val USD_BRL_RATE = 5.0
    const val SHARE_PRICE_BRL = SHARE_PRICE_USD * USD_BRL_RATE
    const val SHARE_REDEMPTION_VALUE_BRL = 48.5
}

enum class Screen { WELCOME, IDENTITY, CREATE, UNLOCK, LOADING, ACTION_LOADING, WALLET, OFFER, PIX, PROCESSING, RECEIPT, TRANSFER, TRANSFERRED, REDEEM, REDEEMED }

data class Profile(
    val id: String = "luiza",
    val displayName: String = "Luiza Moya",
    val pixDestination: String = "Luiza Moya ••42",
)

data class DailyLimit(val limit: Int = 5, val spent: Int = 0, val remaining: Int = 5)

data class Order(val id: String, val quantity: Int, val state: String, val chainTxHash: String? = null, val pixCode: String? = null) {
    /** Short code shown to the user. */
    val code get() = id.take(8).uppercase()

    /** Screen that best represents the order in its current state. */
    val screen
        get() = when (state) {
            OrderState.WAITING_PIX -> Screen.PIX
            OrderState.PIX_RECEIVED -> Screen.PROCESSING
            else -> Screen.RECEIPT
        }
}

/** A redemption of [quantity] shares. Its [id] is chosen by the app, so a repeated request counts once. */
data class Redemption(
    val id: String,
    val quantity: Int,
    val state: String = "finalized",
    val pixDestination: String = "Luiza Moya ••42",
    val burnTxHash: String? = null,
)

data class ShareTransfer(
    val id: String,
    val fromIdentity: String,
    val toIdentity: String,
    val quantity: Int,
    val chainTxHash: String? = null,
)

data class Recovery(
    val id: String,
    val deviceLabel: String,
    val state: String,
    val executeAt: String? = null,
    val expiresAt: String? = null,
)

data class Wallet(
    val balance: Int = 0,
    val orders: List<Order> = emptyList(),
    val redemptions: List<Redemption> = emptyList(),
    val transfers: List<ShareTransfer> = emptyList(),
    val profile: Profile = Profile(),
    val dailyLimit: DailyLimit = DailyLimit(),
    val recovery: Recovery? = null,
    val chainMode: String = "simulation",
    val serverNowMs: Long = 0L,
    val receivedElapsedRealtimeMs: Long = 0L,
) {
    val registered get() = orders.filter { it.state == OrderState.REGISTERED }
    val inProgress get() = orders.filter { it.state == OrderState.WAITING_PIX || it.state == OrderState.PIX_RECEIVED }
}

private val brazil: Locale = Locale.forLanguageTag("pt-BR")

fun redemptionStatus(state: String) = when (state) {
    "locked" -> "Cotas bloqueadas"
    "verified" -> "Pedido conferido"
    "burning" -> "Queimando cotas"
    "pix_credited" -> "Pix liberado"
    "finalized" -> "Cotas finalizadas"
    "cancelled" -> "Cancelado"
    "failed" -> "Não concluído; cotas devolvidas"
    else -> "Em andamento"
}

fun recoveryStatus(state: String) = when (state) {
    "completed" -> "concluída"
    "cancelled" -> "cancelada"
    "expired" -> "expirada"
    "waiting_guardian" -> "aguardando aprovação"
    "waiting_delay" -> "em período de segurança"
    else -> "em andamento"
}

fun shares(quantity: Int) = "$quantity ${if (quantity == 1) "cota" else "cotas"}"

fun money(value: Double): String = NumberFormat.getCurrencyInstance(brazil).format(value)

fun dollars(value: Double): String = NumberFormat.getCurrencyInstance(brazil)
    .apply { currency = Currency.getInstance("USD") }.format(value)

/** Amount in BRL paid for [quantity] shares. */
fun purchaseValue(quantity: Int) = money(quantity * Pricing.SHARE_PRICE_BRL)

/** Estimated BRL value of [quantity] shares at current redemption prices. */
fun redemptionValue(quantity: Int) = money(quantity * Pricing.SHARE_REDEMPTION_VALUE_BRL)
