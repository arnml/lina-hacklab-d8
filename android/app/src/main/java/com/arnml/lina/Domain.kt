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

enum class Screen { WELCOME, IDENTITY, UNLOCK, WALLET, OFFER, PIX, PROCESSING, RECEIPT, REDEEM, REDEEMED }

data class Order(val id: String, val quantity: Int, val state: String) {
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
data class Redemption(val id: String, val quantity: Int)

data class Wallet(
    val balance: Int = 0,
    val orders: List<Order> = emptyList(),
    val redemptions: List<Redemption> = emptyList(),
) {
    val registered get() = orders.filter { it.state == OrderState.REGISTERED }
    val inProgress get() = orders.filter { it.state == OrderState.WAITING_PIX || it.state == OrderState.PIX_RECEIVED }
}

private val brazil: Locale = Locale.forLanguageTag("pt-BR")

fun shares(quantity: Int) = "$quantity ${if (quantity == 1) "cota" else "cotas"}"

fun money(value: Double): String = NumberFormat.getCurrencyInstance(brazil).format(value)

fun dollars(value: Double): String = NumberFormat.getCurrencyInstance(brazil)
    .apply { currency = Currency.getInstance("USD") }.format(value)

/** Amount in BRL paid for [quantity] shares. */
fun purchaseValue(quantity: Int) = money(quantity * Pricing.SHARE_PRICE_BRL)

/** Estimated BRL value of [quantity] shares at current redemption prices. */
fun redemptionValue(quantity: Int) = money(quantity * Pricing.SHARE_REDEMPTION_VALUE_BRL)
