package com.arnml.lina

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Keeps the session token encrypted with an Android Keystore AES-GCM key. */
class TokenStore(context: Context) {
    private val prefs = context.getSharedPreferences("lina_session", Context.MODE_PRIVATE)

    fun exists() = prefs.contains(TOKEN_KEY)

    fun save(token: String) {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val bytes = cipher.iv + cipher.doFinal(token.toByteArray(Charsets.UTF_8))
        prefs.edit().putString(TOKEN_KEY, Base64.encodeToString(bytes, Base64.NO_WRAP)).apply()
    }

    /** Returns the stored token. Throws if it is missing or cannot be decrypted. */
    fun load(): String {
        val bytes = Base64.decode(prefs.getString(TOKEN_KEY, ""), Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(TAG_BITS, bytes.copyOfRange(0, IV_BYTES)))
        return String(cipher.doFinal(bytes.copyOfRange(IV_BYTES, bytes.size)), Charsets.UTF_8)
    }

    /** The first name shown on the welcome screen. It is not secret, so it stays outside the Keystore. */
    fun name(): String? = prefs.getString(NAME_KEY, null)

    fun saveName(name: String) = prefs.edit().putString(NAME_KEY, name).apply()

    fun clear() = prefs.edit().remove(TOKEN_KEY).remove(NAME_KEY).apply()

    private fun secretKey(): SecretKey {
        val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE).apply {
            init(
                KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build()
            )
        }.generateKey()
    }

    private companion object {
        const val TOKEN_KEY = "token"
        const val NAME_KEY = "name"
        const val KEYSTORE = "AndroidKeyStore"
        const val KEY_ALIAS = "lina_demo"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
    }
}
