package io.github.dingdingprojects.hfphone

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Sessions, locked with a key that lives in the phone's own key store and cannot be taken out of it.
 * A password never comes here: it is typed into the page and goes to the web app only.
 */
class Vault(context: Context) {
    private val file = context.getSharedPreferences("sessions", Context.MODE_PRIVATE)

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(NAME, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(
                KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            generateKey()
        }
    }

    @Synchronized
    fun put(id: String, value: String?) {
        if (value.isNullOrEmpty()) return file.edit().remove(id).apply()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()); updateAAD(id.toByteArray()) }
        val sealed = cipher.iv + cipher.doFinal(value.toByteArray())
        file.edit().putString(id, Base64.encodeToString(sealed, Base64.NO_WRAP)).apply()
    }

    /** Null when there is none, or when the phone's key is gone (after a restore, for example): then the person signs in again. */
    @Synchronized
    fun get(id: String): String? = file.getString(id, null)?.let { text ->
        runCatching {
            val sealed = Base64.decode(text, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, 12)); updateAAD(id.toByteArray()) }
            String(cipher.doFinal(sealed, 12, sealed.size - 12))
        }.getOrNull()
    }

    @Synchronized
    fun clear() {
        file.edit().clear().commit()
        runCatching { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(NAME) }
    }

    private companion object { const val NAME = "sessions-1" }
}
