package com.arnml.lina

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Parsed `/api/demo` response. */
data class ApiResponse(
    val wallet: Wallet,
    val signedIn: Boolean,
    val orderId: String?,
    val sessionToken: String?,
)

/** Minimal blocking client for the demo API. Call it off the main thread. */
class LinaApi(baseUrl: String) {
    private val endpoint = baseUrl.trimEnd('/') + "/api/demo"

    /** GET when [body] is null, otherwise POST. Throws with the server's message on failure. */
    fun call(token: String?, body: JSONObject? = null): ApiResponse {
        val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Lina-Client", "android")
            token?.let { setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                requestMethod = "POST"
                setRequestProperty("Content-Type", "application/json")
                doOutput = true
            }
        }
        if (body != null) {
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val status = connection.responseCode
        val text = (if (status in 200..299) connection.inputStream else connection.errorStream)
            .bufferedReader().use { it.readText() }
        connection.disconnect()

        val data = JSONObject(text)
        if (status !in 200..299) throw IllegalStateException(data.optString("error", DEFAULT_ERROR))
        return parse(data)
    }

    private fun parse(data: JSONObject): ApiResponse {
        val items = data.getJSONArray("orders")
        val orders = (0 until items.length()).map {
            val item = items.getJSONObject(it)
            Order(item.getString("id"), item.getInt("quantity"), item.getString("state"))
        }
        val redeemed = data.optJSONArray("redemptions")
        val redemptions = (0 until (redeemed?.length() ?: 0)).map {
            val item = redeemed!!.getJSONObject(it)
            Redemption(item.getString("id"), item.getInt("quantity"))
        }
        return ApiResponse(
            wallet = Wallet(data.getInt("balance"), orders, redemptions),
            signedIn = data.optBoolean("signedIn"),
            orderId = data.optString("orderId").takeIf { it.isNotEmpty() },
            sessionToken = data.optString("sessionToken").takeIf { it.isNotEmpty() },
        )
    }

    private companion object {
        const val TIMEOUT_MS = 12000
        const val DEFAULT_ERROR = "Tente novamente."
    }
}
