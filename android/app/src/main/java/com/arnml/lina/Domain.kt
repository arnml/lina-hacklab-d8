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

enum class Screen { WELCOME, CREATE, UNLOCK, LOADING, ACTION_LOADING, WALLET, OFFER, PIX, BANK_PAY, PROCESSING, RECEIPT, TRANSFER, TRANSFERRED, REDEEM, REDEEMED, BANK_PAYOUT }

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
    /** Estimated payout in BRL cents, as stored by the server. */
    val valueBrlCents: Double = quantity * Pricing.SHARE_REDEMPTION_VALUE_BRL * 100,
) {
    /** The simulated payout Pix already reached the bank account. */
    val paidOut get() = state == "pix_credited" || state == "finalized"
}

data class ShareTransfer(
    val id: String,
    val fromIdentity: String,
    val toIdentity: String,
    val quantity: Int,
    val chainTxHash: String? = null,
)

data class Wallet(
    val balance: Int = 0,
    val orders: List<Order> = emptyList(),
    val redemptions: List<Redemption> = emptyList(),
    val transfers: List<ShareTransfer> = emptyList(),
    val profile: Profile = Profile(),
    val dailyLimit: DailyLimit = DailyLimit(),
    val chainMode: String = "simulation",
    /** A ready-made demo profile: the server signs its operations, so no device passkey is needed. */
    val demoProfile: Boolean = false,
    /** Public address of this profile in the test registry, when there is one. */
    val chainAddress: String? = null,
) {
    val registered get() = orders.filter { it.state == OrderState.REGISTERED }
    val inProgress get() = orders.filter { it.state == OrderState.WAITING_PIX || it.state == OrderState.PIX_RECEIVED }
}

private val brazil: Locale = Locale.forLanguageTag("pt-BR")

fun redemptionStatus(state: String) = when (state) {
    "locked" -> "Cotas bloqueadas"
    "verified" -> "Pedido conferido"
    "burning" -> "Dando baixa nas cotas"
    "pix_credited" -> "Pix liberado"
    "finalized" -> "Cotas finalizadas"
    "cancelled" -> "Cancelado"
    "failed" -> "Não concluído; cotas devolvidas"
    else -> "Em andamento"
}

fun shares(quantity: Int) = "$quantity ${if (quantity == 1) "cota" else "cotas"}"

fun money(value: Double): String = NumberFormat.getCurrencyInstance(brazil).format(value)

fun dollars(value: Double): String = NumberFormat.getCurrencyInstance(brazil)
    .apply { currency = Currency.getInstance("USD") }.format(value)

/** Amount in BRL paid for [quantity] shares. */
fun purchaseValue(quantity: Int) = money(quantity * Pricing.SHARE_PRICE_BRL)

/** Estimated BRL value of [quantity] shares at current redemption prices. */
fun redemptionValue(quantity: Int) = money(quantity * Pricing.SHARE_REDEMPTION_VALUE_BRL)

/** Fictional bank ("Banco Aurora") shown for the simulated Pix. Never a real bank's name, logo or colors. */
object Bank {
    const val NAME = "Banco Aurora"
    const val START_BALANCE = 2840.0
    const val PAYEE = "Lina Investimentos (demonstração)"
}

/** Fictional checking balance: spends what was paid by Pix and adds the redemption Pix received (matches the web). */
fun bankBalance(wallet: Wallet, excludeRedemptionId: String? = null): Double {
    val paid = wallet.orders.filter { it.state != OrderState.WAITING_PIX }.sumOf { it.quantity * Pricing.SHARE_PRICE_BRL }
    val received = wallet.redemptions.filter { it.paidOut && it.id != excludeRedemptionId }.sumOf { it.valueBrlCents / 100 }
    return Bank.START_BALANCE - paid + received
}

/** Links to the public test registry. The UI only ever calls them "Conferir registro". */
fun registryTxUrl(hash: String) = "https://sepolia.etherscan.io/tx/$hash"
fun registryAddressUrl(address: String) = "https://sepolia.etherscan.io/address/$address"
