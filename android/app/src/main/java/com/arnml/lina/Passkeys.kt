package com.arnml.lina

import androidx.core.content.ContextCompat
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException

/** The person cancelled, or the device cannot confirm. [message] is safe to show. */
class PasskeyException(message: String) : IllegalStateException(message)

/**
 * Confirms an operation with the device's passkey (fingerprint, face or PIN) through Credential Manager.
 * The server sends standard WebAuthn options and checks the answer; the private key never leaves the device.
 * Both calls block, so run them off the main thread.
 */
class Passkeys(private val activity: FragmentActivity, private val onSheet: (Boolean) -> Unit = {}) {
    private val manager by lazy { CredentialManager.create(activity) }
    private val executor get() = ContextCompat.getMainExecutor(activity)

    /** Creates a credential from the server's registration options and returns the WebAuthn response JSON. */
    fun create(optionsJson: String): String = sheet { createNow(optionsJson) }

    private fun createNow(optionsJson: String): String {
        val future = CompletableFuture<String>()
        manager.createCredentialAsync(
            activity, CreatePublicKeyCredentialRequest(optionsJson), null, executor,
            object : CredentialManagerCallback<androidx.credentials.CreateCredentialResponse, CreateCredentialException> {
                override fun onResult(result: androidx.credentials.CreateCredentialResponse) {
                    if (result is CreatePublicKeyCredentialResponse) future.complete(result.registrationResponseJson)
                    else future.completeExceptionally(PasskeyException(UNSUPPORTED))
                }
                override fun onError(e: CreateCredentialException) {
                    future.completeExceptionally(PasskeyException(if (e is CreateCredentialCancellationException) CANCELLED else "$UNSUPPORTED (${detail(e.type, e.errorMessage)})"))
                }
            },
        )
        return await(future)
    }

    /** Signs the server's challenge with the saved credential and returns the WebAuthn response JSON. */
    fun get(optionsJson: String): String = sheet { getNow(optionsJson) }

    private fun getNow(optionsJson: String): String {
        val future = CompletableFuture<String>()
        manager.getCredentialAsync(
            activity, GetCredentialRequest(listOf(GetPublicKeyCredentialOption(optionsJson))), null, executor,
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(result: GetCredentialResponse) {
                    val credential = result.credential
                    if (credential is PublicKeyCredential) future.complete(credential.authenticationResponseJson)
                    else future.completeExceptionally(PasskeyException(UNSUPPORTED))
                }
                override fun onError(e: GetCredentialException) {
                    future.completeExceptionally(PasskeyException(if (e is GetCredentialCancellationException) CANCELLED else "$UNSUPPORTED (${detail(e.type, e.errorMessage)})"))
                }
            },
        )
        return await(future)
    }

    /** The system sheet pauses the activity; tell the screen so it does not lock the session meanwhile. */
    private fun <T> sheet(block: () -> T): T {
        onSheet(true)
        try { return block() } finally { onSheet(false) }
    }

    private fun await(future: CompletableFuture<String>): String = try {
        future.get()
    } catch (failure: ExecutionException) {
        throw (failure.cause as? PasskeyException) ?: PasskeyException(UNSUPPORTED)
    }

    /**
     * Asks the server what to sign for [action] and makes the device sign it. Returns the proof to send along
     * with the action, or null when the server does not ask for one.
     */
    fun proof(api: LinaApi, token: String?, action: String, body: JSONObject): JSONObject? {
        val target = JSONObject()
            .put("action", action)
            .put("id", body.optString("transferId").ifEmpty { body.optString("redemptionId") })
            .put("quantity", if (body.has("quantity")) body.get("quantity") else "")
            .put("toIdentity", body.optString("toIdentity"))
        fun challenge() = api.callJson(token, JSONObject().put("action", "passkeyChallenge").put("target", target))
        var current = challenge()
        if (current.optString("kind") == "off") return null
        if (current.optString("kind") == "register") {
            val created = create(current.getJSONObject("options").toString())
            api.callJson(token, JSONObject().put("action", "passkeyRegister")
                .put("passkey", JSONObject().put("challengeId", current.getString("challengeId")).put("response", JSONObject(created))))
            current = challenge()
        }
        val signed = get(current.getJSONObject("options").toString())
        return JSONObject().put("challengeId", current.getString("challengeId")).put("response", JSONObject(signed))
    }

    /** At wallet creation: has the device create the passkey now, so the first purchase needs one confirmation only. */
    fun enroll(api: LinaApi, token: String?) {
        val target = JSONObject().put("action", "enroll").put("id", "").put("quantity", "").put("toIdentity", "")
        val current = api.callJson(token, JSONObject().put("action", "passkeyChallenge").put("target", target))
        if (current.optString("kind") != "register") return
        val created = create(current.getJSONObject("options").toString())
        api.callJson(token, JSONObject().put("action", "passkeyRegister")
            .put("passkey", JSONObject().put("challengeId", current.getString("challengeId")).put("response", JSONObject(created))))
    }

    private fun detail(type: String, message: CharSequence?) = (type.substringAfterLast(".") + (message?.let { ": $it" } ?: "")).take(160)

    private companion object {
        const val CANCELLED = "Confirmação cancelada. Toque de novo para continuar."
        const val UNSUPPORTED = "Este aparelho não permite confirmar com digital, rosto ou PIN."
    }
}
