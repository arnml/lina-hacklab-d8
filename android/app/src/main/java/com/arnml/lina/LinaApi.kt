package com.arnml.lina

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.io.File

/** Parsed `/api/demo` response. */
data class ApiResponse(
    val wallet: Wallet,
    val signedIn: Boolean,
    val orderId: String?,
    val sessionToken: String?,
)

/** A non-2xx answer. [retryAfterSeconds] is the server's `Retry-After` hint, when it sent one. */
class ApiException(val status: Int, message: String, val retryAfterSeconds: Int?) : IllegalStateException(message)

data class VoiceReply(val audioId: String)

/** Minimal blocking client for the demo API. Call it off the main thread. */
class LinaApi(baseUrl: String) {
    private val base = baseUrl.trimEnd('/')
    private val endpoint = "$base/api/demo"
    private val voiceEndpoint = "$base/api/voice"

    /** Uploads a short recording to the app server; the OpenAI credential never reaches Android. */
    fun askVoice(token: String?, audio: File, screen: String, context: String, durationSeconds: Double): VoiceReply {
        val boundary = "LinaVoice${System.currentTimeMillis()}"
        val connection = (URL(voiceEndpoint).openConnection() as HttpURLConnection).apply {
            connectTimeout = TIMEOUT_MS
            readTimeout = VOICE_TIMEOUT_MS
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Accept", "application/json")
            setRequestProperty("X-Lina-Client", "android")
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            token?.let { setRequestProperty("Authorization", "Bearer $it") }
        }
        connection.outputStream.use { output ->
            fun field(name: String, value: String) {
                output.write("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"\r\n\r\n$value\r\n".toByteArray(Charsets.UTF_8))
            }
            field("screen", screen)
            field("context", context)
            field("durationSeconds", durationSeconds.toString())
            output.write("--$boundary\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"pergunta.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n".toByteArray(Charsets.UTF_8))
            audio.inputStream().use { it.copyTo(output) }
            output.write("\r\n--$boundary--\r\n".toByteArray(Charsets.UTF_8))
        }

        val status = connection.responseCode
        val text = (if (status in 200..299) connection.inputStream else connection.errorStream)
            ?.bufferedReader()?.use { it.readText() }.orEmpty()
        connection.disconnect()
        if (status !in 200..299) {
            val message = runCatching { JSONObject(text).optString("error", DEFAULT_ERROR) }.getOrDefault(DEFAULT_ERROR)
            throw ApiException(status, message, null)
        }
        val response = JSONObject(text)
        return VoiceReply(response.optString("audioId", "fallback"))
    }

    /** GET when [body] is null, otherwise POST. Throws with the server's message on failure. */
    fun call(token: String?, body: JSONObject? = null, readTimeoutMs: Int = TIMEOUT_MS, profileId: String? = null): ApiResponse =
        parse(JSONObject(execute(token, body, readTimeoutMs, profileId)))

    /** Same request, for answers that are not a wallet (passkey challenges). */
    fun callJson(token: String?, body: JSONObject, readTimeoutMs: Int = TIMEOUT_MS): JSONObject =
        JSONObject(execute(token, body, readTimeoutMs))

    private fun execute(token: String?, body: JSONObject?, readTimeoutMs: Int, profileId: String? = null): String {
        // A wallet read names the profile in the query; actions carry it in the body.
        val url = if (body == null && profileId != null) "$endpoint?profileId=${java.net.URLEncoder.encode(profileId, "UTF-8")}" else endpoint
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = TIMEOUT_MS
            readTimeout = readTimeoutMs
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
        val retryAfter = connection.getHeaderField("Retry-After")?.trim()?.toIntOrNull()
        val text = (if (status in 200..299) connection.inputStream else connection.errorStream)
            ?.bufferedReader()?.use { it.readText() }.orEmpty()
        connection.disconnect()

        if (status !in 200..299) {
            // Gateways answer 502/504 with HTML, so a body that is not JSON still has to surface as an HTTP failure.
            val message = runCatching { JSONObject(text).optString("error", DEFAULT_ERROR) }.getOrDefault(DEFAULT_ERROR)
            throw ApiException(status, message, retryAfter)
        }
        return text
    }

    private fun parse(data: JSONObject): ApiResponse {
        val items = data.getJSONArray("orders")
        val orders = (0 until items.length()).map {
            val item = items.getJSONObject(it)
            Order(item.getString("id"), item.getInt("quantity"), item.getString("state"), item.optString("chainTxHash").takeIf(String::isNotBlank), item.optString("pixCode").takeIf(String::isNotBlank))
        }
        val redeemed = data.optJSONArray("redemptions")
        val redemptions = (0 until (redeemed?.length() ?: 0)).map {
            val item = redeemed!!.getJSONObject(it)
            Redemption(
                id = item.getString("id"),
                quantity = item.getInt("quantity"),
                state = item.optString("state", "finalized"),
                pixDestination = item.optString("pixDestination", "Luiza Moya ••42"),
                burnTxHash = item.optString("burnTxHash").takeIf(String::isNotBlank),
                valueBrlCents = item.optDouble("valueBrl", item.getInt("quantity") * Pricing.SHARE_REDEMPTION_VALUE_BRL * 100),
            )
        }
        val transfersJson = data.optJSONArray("transfers")
        val transfers = (0 until (transfersJson?.length() ?: 0)).map {
            val item = transfersJson!!.getJSONObject(it)
            ShareTransfer(
                id = item.getString("id"),
                fromIdentity = item.getString("fromIdentity"),
                toIdentity = item.getString("toIdentity"),
                quantity = item.getInt("quantity"),
                chainTxHash = item.optString("chainTxHash").takeIf(String::isNotBlank),
            )
        }
        val profileJson = data.optJSONObject("profile")
        val profile = profileJson?.let {
            Profile(
                id = it.optString("id", "luiza"),
                displayName = it.optString("displayName", "Luiza Moya"),
                pixDestination = it.optString("pixDestination", "Luiza Moya ••42"),
            )
        } ?: Profile()
        val limitJson = data.optJSONObject("dailyLimit")
        val dailyLimit = limitJson?.let {
            DailyLimit(
                limit = it.optInt("limit", 5),
                spent = it.optInt("spent", 0),
                remaining = it.optInt("remaining", 5),
            )
        } ?: DailyLimit()
        return ApiResponse(
            wallet = Wallet(
                balance = data.optInt("balance", 0),
                orders = orders,
                redemptions = redemptions,
                transfers = transfers,
                profile = profile,
                dailyLimit = dailyLimit,
                chainMode = data.optString("chainMode", "invalid"),
                demoProfile = data.optBoolean("demoProfile", false),
                chainAddress = data.optString("chainAddress").takeIf { it.isNotBlank() && it != "null" },
            ),
            signedIn = data.optBoolean("signedIn"),
            orderId = data.optString("orderId").takeIf { it.isNotEmpty() },
            sessionToken = data.optString("sessionToken").takeIf { it.isNotEmpty() },
        )
    }

    /**
     * Ready-made demo profiles: the server signs [target] with the profile's server-held key and returns an
     * ordinary WebAuthn proof to send with the operation. Null when the server does not ask for signatures.
     */
    fun demoSign(token: String?, profileId: String, target: JSONObject): JSONObject? {
        val answer = callJson(token, JSONObject().put("action", "demoSign").put("profileId", profileId).put("target", target))
        if (answer.optString("kind") == "off") return null
        return answer.getJSONObject("proof")
    }

    private companion object {
        const val TIMEOUT_MS = 12000
        const val VOICE_TIMEOUT_MS = 25000
        const val DEFAULT_ERROR = "Tente novamente."
    }
}
